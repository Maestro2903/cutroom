import { useEffect } from "react";

let page = "";
let count = 0;
const write = () => void (document.title = `${count ? `(${count}) ` : ""}${page ? `${page}, Cutroom` : "Cutroom"}`);
export function useTitle(name: string) {
  useEffect(() => {
    page = name;
    write();
    return () => {
      if (page !== name) return;
      page = "";
      write();
    };
  }, [name]);
}
export const titleCount = (n: number) => {
  count = n;
  write();
};
