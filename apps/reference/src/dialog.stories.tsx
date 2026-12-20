import type { Meta, StoryObj } from "@storybook/react-vite";
import { Preview } from "./registry";

export default { id: "dialog", title: "dialog" } satisfies Meta;

export const Closed = () => <Preview id="dialog--closed" />;
export const Open = {
  render: () => <Preview id="dialog--open" waitForPlay />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Record sighting" }));
    await canvas.findByRole("dialog", { name: "Record sighting" });
  },
} satisfies StoryObj;
export const Incomplete = () => <Preview id="dialog--incomplete" />;
export const Populated = () => <Preview id="dialog--populated" />;
