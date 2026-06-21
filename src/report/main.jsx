import React from "react";
import { createRoot } from "react-dom/client";
import { ConstructionReportPage } from "./components/ConstructionReportPage";
import "./styles.css";

createRoot(document.getElementById("construction-report-root")).render(
  <React.StrictMode>
    <ConstructionReportPage />
  </React.StrictMode>
);
