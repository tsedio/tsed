import {BaseContext} from "@tsed/di";
import {Catch} from "../decorators/catch.js";
import type {ExceptionFilterMethods} from "../interfaces/ExceptionFilterMethods.js";

const HTML_ENTITIES: Record<string, string> = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};

// the string is sent as text/html: escape it so a thrown message cannot inject markup (reflected XSS)
const toHTML = (message = "") =>
  String(message)
    .replace(/[&<>"']/g, (char) => HTML_ENTITIES[char])
    .replace(/\n/g, "<br />");

@Catch(String)
export class StringErrorFilter implements ExceptionFilterMethods {
  catch(error: string, ctx: BaseContext): void {
    ctx.response.contentType("text/html").status(404).body(toHTML(error));
  }
}
