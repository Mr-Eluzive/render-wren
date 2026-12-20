import { createAgent } from "@ui-sdk/react/agent";
import "./cases.css";

declare global {
  interface Window {
    agent: ReturnType<typeof createAgent>;
  }
}

window.agent = createAgent();
