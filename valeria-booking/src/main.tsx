import React from "react";
import {createRoot} from "react-dom/client";
import Salon from "./salon";
import LegalPage,{LEGAL,PRIVACY} from "./legal";
import "./globals.css";
const path=location.pathname.replace(/\/$/,"");
createRoot(document.getElementById("root")!).render(<React.StrictMode>{path===PRIVACY?<LegalPage page="privacy"/>:path===LEGAL?<LegalPage page="legal"/>:<Salon/>}</React.StrictMode>);
