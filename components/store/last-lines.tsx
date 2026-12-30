/** What stands at the very bottom of every page of the store. */
export const LastLines = ({ name }: { name: string }) => (
  <div className="mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t pt-6">
    <p>
      © {new Date().getFullYear()} {name}
    </p>
    <p>
      Built with{' '}
      <span role="img" aria-label="love">
        ♥︎
      </span>{' '}
      in India by{' '}
      <a href="https://freecommerce.in" className="underline hover:text-foreground">
        FreeCommerce
      </a>
    </p>
  </div>
);
