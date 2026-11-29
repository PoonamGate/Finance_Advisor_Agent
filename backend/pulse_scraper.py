import os
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import requests
from bs4 import BeautifulSoup
from qdrant_client import models
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    FilterSelector,
    PayloadSchemaType,
    PointStruct,
    Range,
    VectorParams,
)

PULSE_URL = "https://pulse.zerodha.com"
IST = timezone(timedelta(hours=5, minutes=30))
DEFAULT_RETENTION_DAYS = 5


def _parse_pulse_datetime(date_title: Optional[str], relative_text: Optional[str] = None) -> datetime:
    """Parse Zerodha Pulse timestamp strings (IST) into a UTC datetime."""
    now_utc = datetime.now(timezone.utc)

    if date_title:
        cleaned = " ".join(date_title.strip().split())
        for fmt in ("%I:%M %p, %d %b %Y", "%d %b %Y, %I:%M %p", "%d %b %Y %H:%M"):
            try:
                dt_ist = datetime.strptime(cleaned, fmt).replace(tzinfo=IST)
                return dt_ist.astimezone(timezone.utc)
            except ValueError:
                continue

    if relative_text:
        rel = relative_text.strip().lower()
        match = re.search(r"(\d+(?:\.\d+)?)\s+(minute|min|hour|hr|day)s?\s+ago", rel)
        if match:
            val = float(match.group(1))
            unit = match.group(2)
            if unit.startswith("min"):
                return now_utc - timedelta(minutes=val)
            if unit.startswith("h"):
                return now_utc - timedelta(hours=val)
            if unit.startswith("d"):
                return now_utc - timedelta(days=val)

    return now_utc


def _make_point_uuid(unique_key: str) -> str:
    """Generate a deterministic UUID string for Qdrant point IDs."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, unique_key))


def scrape_zerodha_pulse(url: str = PULSE_URL, timeout: int = 20) -> List[Dict[str, Any]]:
    """
    Scrape financial news items from https://pulse.zerodha.com.
    Returns deduplicated article dicts with normalized timestamps and embedding text.
    """
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        )
    }
    response = requests.get(url, headers=headers, timeout=timeout)
    response.raise_for_status()

    soup = BeautifulSoup(response.text, "html.parser")
    raw_items = soup.select("li.box.item")

    articles: List[Dict[str, Any]] = []
    seen_ids = set()

    def _add_article(
        title: str,
        link: str,
        desc: str,
        feed: str,
        date_title: Optional[str],
        rel_date: Optional[str],
    ) -> None:
        clean_title = " ".join(title.split())
        if not clean_title:
            return

        dedup_key = f"zerodha_pulse:{link or clean_title}"
        point_id = _make_point_uuid(dedup_key)
        if point_id in seen_ids:
            return
        seen_ids.add(point_id)

        clean_feed = re.sub(r"^[—\-–\s]+", "", feed or "").strip() or "Zerodha Pulse"
        clean_desc = " ".join((desc or "").split())
        published_utc = _parse_pulse_datetime(date_title, rel_date)
        published_ist = published_utc.astimezone(IST).strftime("%Y-%m-%d %I:%M %p IST")
        published_iso = published_utc.isoformat()
        published_ts = published_utc.timestamp()

        text_parts = [
            f"Headline: {clean_title}",
            f"Source: {clean_feed}",
            f"Published: {published_ist}",
        ]
        if clean_desc:
            text_parts.append(f"Summary: {clean_desc}")
        if link:
            text_parts.append(f"URL: {link}")

        full_text = "\n".join(text_parts)

        articles.append(
            {
                "chunk_id": point_id,
                "doc_id": point_id,
                "chunk_index": 0,
                "chunk_length": len(full_text),
                "title": clean_title,
                "summary": clean_desc,
                "feed": clean_feed,
                "file_name": f"zerodha_pulse_{published_utc.strftime('%Y-%m-%d')}",
                "uri": link or url,
                "url": link or url,
                "published_at": published_iso,
                "published_ts": published_ts,
                "source_type": "zerodha_pulse",
                "text": full_text,
            }
        )

    for item in raw_items:
        title_link = item.select_one("h2.title a")
        if not title_link:
            continue

        title = title_link.get_text(" ", strip=True)
        link = (title_link.get("href") or "").strip()
        desc_el = item.select_one("div.desc")
        desc = desc_el.get_text(" ", strip=True) if desc_el else ""
        date_el = item.select_one(":scope > span.date") or item.select_one("span.date")
        feed_el = item.select_one(":scope > span.feed") or item.select_one("span.feed")

        date_title = date_el.get("title") if date_el else None
        rel_date = date_el.get_text(" ", strip=True) if date_el else None
        feed = feed_el.get_text(" ", strip=True) if feed_el else "Zerodha Pulse"

        _add_article(title, link, desc, feed, date_title, rel_date)

        # Also capture related stories listed under the item
        for sim in item.select("ul.similar li"):
            sim_link_el = sim.select_one("a.title2") or sim.select_one("a")
            if not sim_link_el:
                continue
            sim_title = sim_link_el.get_text(" ", strip=True)
            sim_link = (sim_link_el.get("href") or "").strip()
            sim_date_el = sim.select_one("span.date")
            sim_feed_el = sim.select_one("span.feed")
            _add_article(
                sim_title,
                sim_link,
                "",
                sim_feed_el.get_text(" ", strip=True) if sim_feed_el else feed,
                sim_date_el.get("title") if sim_date_el else date_title,
                sim_date_el.get_text(" ", strip=True) if sim_date_el else rel_date,
            )

    return articles


def _ensure_collection_and_indexes(qdrant_engine: Any) -> None:
    """Create the Qdrant collection and published_ts payload index if missing."""
    client = qdrant_engine.client
    collection_name = qdrant_engine.collection_name

    if not client.collection_exists(collection_name):
        client.create_collection(
            collection_name=collection_name,
            vectors_config=VectorParams(size=384, distance=Distance.COSINE),
        )
        print(f"✓ Created Qdrant collection '{collection_name}'")

    try:
        client.create_payload_index(
            collection_name=collection_name,
            field_name="published_ts",
            field_schema=PayloadSchemaType.FLOAT,
        )
    except Exception:
        # Index may already exist
        pass


def prune_old_pulse_records(qdrant_engine: Any, retention_days: int = DEFAULT_RETENTION_DAYS) -> float:
    """Delete Qdrant points older than `retention_days` based on `published_ts`."""
    cutoff_dt = datetime.now(timezone.utc) - timedelta(days=retention_days)
    cutoff_ts = cutoff_dt.timestamp()

    if not qdrant_engine.client.collection_exists(qdrant_engine.collection_name):
        return cutoff_ts

    qdrant_engine.client.delete(
        collection_name=qdrant_engine.collection_name,
        points_selector=FilterSelector(
            filter=Filter(
                must=[
                    FieldCondition(
                        key="published_ts",
                        range=Range(lt=cutoff_ts),
                    )
                ]
            )
        ),
    )
    print(f"🧹 Pruned Qdrant records older than {retention_days} days (before {cutoff_dt.isoformat()})")
    return cutoff_ts


def sync_pulse_to_qdrant(
    qdrant_engine: Any,
    retention_days: int = DEFAULT_RETENTION_DAYS,
    batch_size: int = 32,
) -> Dict[str, Any]:
    """
    Scrape Zerodha Pulse, prune records older than `retention_days`,
    and upsert recent articles into Qdrant using Qdrant Cloud Inference.
    """
    started_at = time.time()
    _ensure_collection_and_indexes(qdrant_engine)

    # 1. Remove records older than retention_days
    cutoff_ts = prune_old_pulse_records(qdrant_engine, retention_days=retention_days)
    cutoff_iso = datetime.fromtimestamp(cutoff_ts, tz=timezone.utc).isoformat()

    # 2. Scrape latest news from pulse.zerodha.com
    scraped_articles = scrape_zerodha_pulse()
    fresh_articles = [a for a in scraped_articles if a.get("published_ts", 0) >= cutoff_ts]

    model_name = getattr(qdrant_engine, "embedding_model_name", "sentence-transformers/all-minilm-l6-v2")

    # 3. Upsert in batches using Qdrant Cloud Inference (models.Document)
    upserted = 0
    if fresh_articles:
        points: List[PointStruct] = []
        for doc in fresh_articles:
            payload = {
                "text": doc["text"],
                "doc_id": doc["doc_id"],
                "chunk_id": doc["chunk_id"],
                "chunk_index": doc["chunk_index"],
                "chunk_length": doc["chunk_length"],
                "file_name": doc["file_name"],
                "uri": doc["uri"],
                "url": doc["url"],
                "title": doc["title"],
                "summary": doc["summary"],
                "feed": doc["feed"],
                "published_at": doc["published_at"],
                "published_ts": doc["published_ts"],
                "source_type": doc["source_type"],
            }
            points.append(
                PointStruct(
                    id=doc["chunk_id"],
                    vector=models.Document(text=doc["text"], model=model_name),
                    payload=payload,
                )
            )

            if len(points) >= batch_size:
                qdrant_engine.client.upsert(
                    collection_name=qdrant_engine.collection_name,
                    points=points,
                )
                upserted += len(points)
                points = []

        if points:
            qdrant_engine.client.upsert(
                collection_name=qdrant_engine.collection_name,
                points=points,
            )
            upserted += len(points)

    elapsed = round(time.time() - started_at, 2)
    summary = {
        "source": PULSE_URL,
        "collection": qdrant_engine.collection_name,
        "scraped_total": len(scraped_articles),
        "within_retention_window": len(fresh_articles),
        "upserted": upserted,
        "retention_days": retention_days,
        "cutoff_iso": cutoff_iso,
        "synced_at": datetime.now(timezone.utc).isoformat(),
        "duration_seconds": elapsed,
    }
    print(
        f"📰 Zerodha Pulse sync complete: {upserted} articles upserted "
        f"(last {retention_days} days retained) in {elapsed}s"
    )
    return summary


if __name__ == "__main__":
    from dotenv import load_dotenv
    load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))
    from engine import QdrantSearchEngine

    collection = os.getenv("QDRANT_COLLECTION", "FINANCE")
    retention = int(os.getenv("PULSE_RETENTION_DAYS", str(DEFAULT_RETENTION_DAYS)))
    engine = QdrantSearchEngine(collection_name=collection)
    result = sync_pulse_to_qdrant(engine, retention_days=retention)
    print(result)
