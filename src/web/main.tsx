import { render } from "preact";
import { ChangeTreeView } from "./ChangeTree";
import "./style.css";

const root = document.getElementById("app");
if (root !== null) render(<ChangeTreeView />, root);
