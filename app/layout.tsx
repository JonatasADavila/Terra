import type { Metadata } from "next";
export const metadata: Metadata = {title:"Terra — Todo caminho pode ser melhor",description:"Mobilidade sustentável com trajetos, lugares e comunidade no mesmo mapa."};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>;}