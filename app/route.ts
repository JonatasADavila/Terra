import {shell} from "../lib/shell";
export async function GET(){ return new Response(shell,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Permissions-Policy":"geolocation=(self)"}}); }
