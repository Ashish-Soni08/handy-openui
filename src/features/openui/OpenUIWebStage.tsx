import React from "react";
import { OpenUIVoiceCanvas } from "./OpenUIVoiceCanvas";

export const OpenUIWebStage: React.FC = () => {
  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "28px 20px",
        boxSizing: "border-box",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background:
          "radial-gradient(95% 70% at 88% 8%, rgba(242,140,187,0.12) 0%, transparent 56%), #1c1b19",
      }}
      data-testid="openui-web-stage"
    >
      <OpenUIVoiceCanvas />
    </main>
  );
};
