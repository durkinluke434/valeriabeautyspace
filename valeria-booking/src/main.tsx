import React from "react";
import {createRoot} from "react-dom/client";
import Salon from "./salon";
import "./globals.css";
createRoot(document.getElementById("root")!).render(<React.StrictMode><Salon/></React.StrictMode>);
