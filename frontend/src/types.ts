// Mirror of the bus.db `messages` row, plus a few client-only fields.
// Keep in sync with init_bus.py.

export type Direction = "inbound" | "outbound";
export type MessageType = "command" | "result" | "error" | "critical" | "log";
export type MessageStatus = "pending" | "running" | "done" | "error";

export interface Message {
  id: number;
  thread_id: string;
  direction: Direction;
  type: MessageType;
  command_raw: string | null;
  payload: string;
  payload_data: string | null;
  status: MessageStatus;
  ts: number;
  read: number;
}

export interface BotCommand {
  trigger: string;
  native: string;
  description: string;
  usage: string;
}

export interface Bot {
  name: string;
  description: string | null;
  tags: string[];
  status: string | null;
  restarts: number;
  last_message_ts: number | null;
  commands: BotCommand[];
}
