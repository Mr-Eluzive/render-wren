import type { Meta } from "@storybook/react-vite";
import { Preview } from "./registry";

export default { id: "status", title: "status" } satisfies Meta;

export const Loading = () => <Preview id="status--loading" />;
export const Ready = () => <Preview id="status--ready" />;
export const Empty = () => <Preview id="status--empty" />;
export const Error = () => <Preview id="status--error" />;
