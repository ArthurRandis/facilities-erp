import type { SVGProps } from "react";
const paths = {
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  folder: "M3 7V5a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z",
  building: "M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16 M16 9h4v12 M2 21h20 M8 7h4 M8 11h4 M8 15h4 M9 21v-2h2v2",
  store: "M3 10v10h18V10 M2 10l2-7h16l2 7 M2 10a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 M9 20v-6h6v6",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M22 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75 M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
  clipboard: "M9 3H6a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-3 M9 2h6v4H9z M8 12h8 M8 16h5",
  box: "m3 7 9-5 9 5v10l-9 5-9-5V7Z m0 0 9 5 9-5 M12 12v10 M7.5 4.5l9 5",
  truck: "M1 4h14v13H1z M15 9h4l3 4v4h-7 M4 17a3 3 0 1 0 6 0 M16 17a3 3 0 1 0 6 0",
  wallet: "M20 8V4H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h15V8H5 M16 12h5v6h-5z",
  chart: "M3 3v18h18 M7 14l4-4 4 3 6-7",
  refresh: "M20 7a9 9 0 0 0-15-2L2 8 M2 3v5h5 M4 17a9 9 0 0 0 15 2l3-3 M22 21v-5h-5",
  chevron: "m9 5 7 7-7 7", arrow: "M4 12h16 m-6-6 6 6-6 6",
  menu: "M3 6h18 M3 12h18 M3 18h18", panel: "M3 3h18v18H3z M9 3v18", close: "m6 6 12 12 M6 18 18 6",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1 1 M18 18l1 1 M5 19l1-1 M18 6l1-1",
  moon: "M21 12.8A9 9 0 0 1 11.2 3 9 9 0 1 0 21 12.8Z",
  logout: "M9 3H4v18h5 M9 12h13 m-5-5 5 5-5 5",
  sparkles: "m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z",
  shield: "m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6l9-4Z m-4 10 3 3 5-6",
  lock: "M5 11h14v10H5z M8 11V7a4 4 0 1 1 8 0v4 M12 15v2",
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  pencil: "m4 16-1 5 5-1L20 8a2.8 2.8 0 0 0-4-4L4 16Z M14 6l4 4",
} as const;
export type IconName = keyof typeof paths;
export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props}><path d={paths[name]} /></svg>;
}
