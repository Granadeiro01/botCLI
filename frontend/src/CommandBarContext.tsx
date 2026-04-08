import { createContext, useContext, useState, type ReactNode } from "react";

// Lets CommandList prefill the input on CommandBar by writing to a shared atom.

interface Ctx {
  pending: string;
  setPending: (v: string) => void;
}

const CommandBarCtx = createContext<Ctx>({
  pending: "",
  setPending: () => {},
});

export function CommandBarProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState("");
  return (
    <CommandBarCtx.Provider value={{ pending, setPending }}>
      {children}
    </CommandBarCtx.Provider>
  );
}

export function useCommandBar() {
  return useContext(CommandBarCtx);
}
