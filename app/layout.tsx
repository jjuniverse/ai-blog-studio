import type { Metadata, Viewport } from 'next';
import './globals.css';
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };
export const metadata: Metadata = {title:'AI Creator Studio | 콘텐츠 운영',description:'AI 콘텐츠 제작 및 발행 관리 워크스페이스'};
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="ko"><body>{children}</body></html>}
