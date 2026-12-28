// worker.js — the desk (desk.js) away from the page's own thread.
import { createDesk } from './desk.js';
const desk = createDesk((answer, transfer = []) => self.postMessage(answer, transfer));
self.onmessage = ({ data }) => desk(data);
