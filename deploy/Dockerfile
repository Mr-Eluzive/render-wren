FROM node:24.22.2-bookworm@sha256:8fa96264f302f58bbb13aa7339c541547b56975766ce956c875da149452a3e40 AS runtime
FROM mcr.microsoft.com/playwright:v1.66.0-noble@sha256:34fd38488e4367bb217f88795119f8f07eb2822ee8684d7f24d3430945319bbe

COPY --from=runtime /usr/local/bin/node /usr/local/bin/node
ENV CI=true STORYBOOK_DISABLE_TELEMETRY=1
RUN curl -fsSL https://registry.npmjs.org/pnpm/-/pnpm-11.25.0.tgz -o /tmp/pnpm.tgz \
 && echo '5cde925b4f075f725eb71fbae18a42ffe784524789f19b61c731cb8721ec28aaee160e01a8d5af4fedb2a42cdbf300efe23db356b0d4a17b4d63e11f8ab7c956  /tmp/pnpm.tgz' | sha512sum -c - \
 && mkdir /opt/pnpm \
 && tar xzf /tmp/pnpm.tgz --strip-components=1 -C /opt/pnpm \
 && ln -s /opt/pnpm/bin/pnpm.mjs /usr/local/bin/pnpm \
 && rm /tmp/pnpm.tgz

WORKDIR /mirror
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/reference/package.json apps/reference/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
COPY packages/sdk/package.json packages/sdk/
RUN pnpm install --frozen-lockfile --ignore-scripts \
 && rm -rf node_modules apps/*/node_modules packages/*/node_modules
WORKDIR /work
