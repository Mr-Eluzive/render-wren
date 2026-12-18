# ADR 003 · Capture beside the build

**Capture location confirmed, implementation proposed** · R4, R6, R7

Run the browser on the developer machine or CI runner. A server fleet that renders uploaded builds would centralize fonts and browsers but would also execute submitted JavaScript inside the installation. CI capture keeps the first deployment small. It shifts reproducibility and evidence integrity to trusted pipelines. Label local submissions and restrict promotion to trusted sources configured by the maintainer. A token alone cannot prove the code at a claimed SHA.

The Storybook adapter builds with the project's configured script or reads a prebuilt directory. Serve only on loopback. Discover stories from the index, exclude docs entries, run each in an isolated browser context and wait for render and play completion, fonts and loaded images. Bound waits and record console errors. Pin browser, fonts, locale, time zone, viewport, scale and motion settings in a versioned capture image available from a local mirror. Inject axe locally after story settlement. Record scan failures independently.

Separate build/capture and authenticated publication in CI. Keep upload secrets out of untrusted scripts, browser contexts and fork jobs. Validate staged output before publication. No secret-bearing job executes submitted code. Provide a one-command wrapper for trusted projects.

Emit the [manifest](../architecture.md) from every adapter. Never require Storybook IDs outside the adapter. Test a non-Storybook producer before adding another browser integration. Revisit hosted capture if users cannot operate trusted runners.
