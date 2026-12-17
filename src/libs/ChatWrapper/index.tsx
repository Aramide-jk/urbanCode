"use client";

import { useState } from "react";
import ClientWorkspaceShell from "@/layouts/ClientWorkspaceShell";
import { Pill, Button } from "@/components";
import {
  ChatLayout,
  ThreadSidebar,
  ConversationPane,
  ConversationHeader,
  MessageStream,
  InputBar,
} from "./styled";
import { MOCK_CHAT_MESSAGES } from "@/constants/mockData";
import type { IChatMessage } from "@/types";

export default function ChatWrapper() {
  const [messages, setMessages] = useState<IChatMessage[]>(MOCK_CHAT_MESSAGES);
  const [inputText, setInputText] = useState("");

  const handleSendMessage = () => {
    if (!inputText.trim()) return;

    const newMsg: IChatMessage = {
      id: "msg-" + Date.now(),
      projectId: "proj-1",
      senderName: "You (Client)",
      senderRole: "Client",
      isClient: true,
      text: inputText.trim(),
      timestamp: "Just now",
    };

    setMessages((prev) => [...prev, newMsg]);
    setInputText("");

    // Simulate instant auto-reply from Super Admin after 1.5 seconds
    setTimeout(() => {
      const replyMsg: IChatMessage = {
        id: "msg-reply-" + Date.now(),
        projectId: "proj-1",
        senderName: "Arc. Amina (Super Admin / Director)",
        senderRole: "CEO",
        isClient: false,
        text: "Noted Alhaji! We have logged this directly with our resident site engineer.",
        timestamp: "Just now",
      };
      setMessages((prev) => [...prev, replyMsg]);
    }, 1400);
  };

  return (
    <ClientWorkspaceShell
      title="Messages"
      subtitle="A shared project channel with your UrbanCode team."
      actions={<Pill tone="green">● Team Active Online</Pill>}
    >
      <ChatLayout>
        <ThreadSidebar>
          <div className="thread-item active">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b>UrbanCode Lead Team</b>
              <span style={{ fontSize: "8px", color: "var(--uc-grey)" }}>11:20 AM</span>
            </div>
            <p>Engr. Farouk: Sample tiles ready for review</p>
          </div>
          <div className="thread-item">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b>Quantity Surveyor</b>
              <span style={{ fontSize: "8px", color: "var(--uc-grey)" }}>Nov 14</span>
            </div>
            <p>Interim valuation certificate #02 issued</p>
          </div>
        </ThreadSidebar>

        <ConversationPane>
          <ConversationHeader>
            <div>
              <strong>UrbanCode Executive & Project Team</strong>
              <span>Hillview Residence · Real-time encrypted feed</span>
            </div>
            <Pill tone="green">Active</Pill>
          </ConversationHeader>

          <MessageStream>
            {messages.map((m) => (
              <div key={m.id} className={`bubble ${m.isClient ? "outgoing" : "incoming"}`}>
                <span className="author">
                  {m.senderName} ({m.senderRole})
                </span>
                {m.text}
                <span className="time">{m.timestamp}</span>
              </div>
            ))}
          </MessageStream>

          <InputBar>
            <button
              type="button"
              onClick={() => alert("Upload photo or document to chat...")}
              style={{ background: "transparent", border: "none", fontSize: "16px", cursor: "pointer" }}
              title="Attach File"
            >
              📎
            </button>
            <input
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSendMessage();
              }}
              placeholder="Type your message to the UrbanCode directors..."
            />
            <Button variant="primary" size="sm" onClick={handleSendMessage}>
              Send Message
            </Button>
          </InputBar>
        </ConversationPane>
      </ChatLayout>
    </ClientWorkspaceShell>
  );
}
