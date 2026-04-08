import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { Feed } from "./Feed";
import { Thread } from "./Thread";
import { CommandList } from "./CommandList";
import { BotStatus } from "./BotStatus";
import { CommandBarProvider } from "./CommandBarContext";

export function App() {
  return (
    <BrowserRouter basename="/app">
      <CommandBarProvider>
        <header className="header">
          <Link to="/" className="title">
            botctl
          </Link>
          <Link to="/status" className="iconbtn" aria-label="bot status">
            ⚙
          </Link>
        </header>
        <main className="main">
          <Routes>
            <Route path="/" element={<Feed />} />
            <Route path="/bot/:name" element={<Thread />} />
            <Route path="/commands" element={<CommandList />} />
            <Route path="/status" element={<BotStatus />} />
          </Routes>
        </main>
      </CommandBarProvider>
    </BrowserRouter>
  );
}
