# Contributing

Thank you for helping. Bug reports, fixes, payment gateways, couriers and corrections of the texts are all welcome.

- **A bug or an idea:** open an issue. For a bug, say what you did, what happened and what you expected. Leave out keys, and the names and addresses of customers.
- **A security problem:** do not open an issue. See [SECURITY.md](SECURITY.md).
- **A large change:** open an issue first, so that you do not work on something that cannot be included.
- **A theme:** you can share it yourself, without a pull request. See [docs/themes.md](docs/themes.md).

## Pull requests

1. Accept the [contributor agreement](CLA.md) with the sentence at its end. You keep your copyright. We ask for it so that all of FreeCommerce can be published and offered by one party, also in hosted and paid versions. Pull requests cannot be merged without it.
2. Run the checks:

   ```bash
   npm install
   npm run typecheck
   npm test
   ```

3. Add a test for what you change, and a line to `CHANGELOG.md` when owners or developers will notice it. If owners will notice it, also put an entry at the top of `lib/updates.json`: the Updates page of every store counts by that list. Never change the `id` of an entry that is already published.
4. Keep one pull request to one subject.

The [README](README.md#architecture) explains how the project is put together and how to add a gateway.
