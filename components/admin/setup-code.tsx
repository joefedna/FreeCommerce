import { Button } from '@/components/ui/button';

/** How to add the code that proves whose store this is, when there is none. */
export function SetupCodeHelp({ server, waiting, onCheck }: { server: boolean; /** The store has no owner yet. */ waiting?: boolean; onCheck: () => void }) {
  const code = <span className="font-mono">SETUP_CODE</span>;
  return (
    <div className="space-y-4 text-sm">
      {server ? (
        waiting ? (
          <p>This store was open for setup for an hour after it started, so that nobody else can claim it later. Restart the server or its service, then come back here.</p>
        ) : (
          <>
            <p>To choose a new password, first prove that this server is yours.</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Add a variable named {code} to your server or service. For the value, make up a random text of at least 16 characters.</li>
              <li>Start it again, then come back here.</li>
            </ol>
          </>
        )
      ) : (
        <>
          <p>This store needs a setup code first, so that nobody else can claim it.</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              Open your{' '}
              <a href="https://dash.cloudflare.com/?to=/:account/workers-and-pages" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                Workers in Cloudflare
              </a>{' '}
              and choose this one.
            </li>
            <li>Go to Settings, then Variables and Secrets, and add a secret.</li>
            <li>Name it {code}. For the value, make up a random text of at least 16 characters and keep it.</li>
            <li>Deploy, then come back here.</li>
          </ol>
        </>
      )}
      <Button type="button" onClick={onCheck}>
        Check again
      </Button>
    </div>
  );
}
