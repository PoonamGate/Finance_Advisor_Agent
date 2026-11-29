import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

const Privacy = () => {
  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container flex h-14 items-center">
          <Link to="/">
            <Button variant="ghost" size="sm" className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Back to Chat
            </Button>
          </Link>
        </div>
      </header>

      {/* Content */}
      <main className="container max-w-4xl py-8">
        <div className="space-y-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Privacy Policy</h1>
            <p className="text-muted-foreground mt-2">
              Last updated: {new Date().toLocaleDateString()}
            </p>
          </div>

          <div className="space-y-6">
            <section>
              <h2 className="text-2xl font-semibold mb-4">Information We Process</h2>
              <div className="space-y-3 text-sm">
                <p>FinSight Agent processes information needed to deliver financial research and portfolio advisory responses, such as:</p>
                <ul className="list-disc pl-6 space-y-1">
                  <li>Financial research queries and chat messages</li>
                  <li>Optional audio recordings when using voice-to-text input</li>
                </ul>
              </div>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4">How We Use Your Information</h2>
              <div className="space-y-3 text-sm">
                <p>We use the information processed by the application to:</p>
                <ul className="list-disc pl-6 space-y-1">
                  <li>Provide and improve our financial intelligence and market advisory services</li>
                  <li>Maintain your conversation history locally in your browser</li>
                  <li>Retrieve relevant financial filings, research context, and market insights</li>
                  <li>Ensure the reliability and integrity of the platform</li>
                </ul>
              </div>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4">Local Storage &amp; Data Control</h2>
              <p className="text-sm">
                Your chat history and conversation threads are stored locally in your browser&apos;s storage.
                You can delete individual conversations or clear your browser storage at any time.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4">Financial Disclaimer</h2>
              <p className="text-sm">
                FinSight Agent is an agentic AI research and portfolio advisory assistant for analysts and traders. Outputs are
                for informational and analytical purposes only and do not constitute personalized investment,
                legal, or tax advice.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4">Contact Us</h2>
              <p className="text-sm">
                If you have any questions about this Privacy Policy or our data practices,
                please reach out through the project repository or support channels.
              </p>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Privacy;
