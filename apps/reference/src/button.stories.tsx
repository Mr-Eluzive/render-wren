import type { Meta } from "@storybook/react-vite";
import { Preview } from "./registry";

export default { id: "button", title: "button" } satisfies Meta;

export const Primary = () => <Preview id="button--primary" />;
export const Secondary = () => <Preview id="button--secondary" />;
export const Disabled = () => <Preview id="button--disabled" />;
export const IconOnly = () => <Preview id="button--icon-only" />;
