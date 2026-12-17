"use client";

import styled from "styled-components";

export const ChatLayout = styled.div`
  display: grid;
  grid-template-columns: 260px 1fr;
  background: #ffffff;
  border-radius: var(--r-sm);
  border: 1px solid var(--uc-line);
  height: 600px;
  overflow: hidden;
  box-shadow: var(--shadow-sm);

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
  }
`;

export const ThreadSidebar = styled.div`
  border-right: 1px solid var(--uc-line);
  background: #fbfbfc;
  overflow-y: auto;

  .thread-item {
    padding: 14px 16px;
    border-bottom: 1px solid #f0f2f4;
    cursor: pointer;
    transition: background 0.15s ease;

    &:hover {
      background: #f2f5f8;
    }

    &.active {
      background: #eef3f8;
      border-left: 3px solid var(--uc-blue-badge);
    }

    b {
      font-size: 12px;
      display: block;
      color: var(--uc-navy);
      margin-bottom: 2px;
    }

    p {
      font-size: 10px;
      color: var(--uc-grey);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
`;

export const ConversationPane = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #ffffff;
`;

export const ConversationHeader = styled.div`
  padding: 14px 20px;
  border-bottom: 1px solid var(--uc-line);
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #fafaf8;

  strong {
    font-size: 13px;
    color: var(--uc-navy);
    display: block;
  }

  span {
    font-size: 9px;
    color: var(--uc-grey);
  }
`;

export const MessageStream = styled.div`
  flex: 1;
  padding: 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  background: #f8f9fa;

  .bubble {
    max-width: 72%;
    padding: 12px 16px;
    border-radius: var(--r-sm);
    font-size: 12px;
    line-height: 1.55;
    position: relative;

    &.incoming {
      background: #ffffff;
      color: var(--uc-ink);
      border: 1px solid #e2e6eb;
      align-self: flex-start;
      border-bottom-left-radius: 2px;

      .author {
        color: var(--uc-wine);
      }
    }

    &.outgoing {
      background: var(--uc-navy);
      color: #ffffff;
      align-self: flex-end;
      border-bottom-right-radius: 2px;

      .author {
        color: #cad3dc;
      }
    }

    .author {
      font-size: 9px;
      font-weight: 700;
      margin-bottom: 4px;
      display: block;
    }

    .time {
      font-size: 8px;
      opacity: 0.65;
      margin-top: 6px;
      display: block;
      text-align: right;
    }
  }
`;

export const InputBar = styled.div`
  padding: 12px 18px;
  border-top: 1px solid var(--uc-line);
  background: #ffffff;
  display: flex;
  gap: 10px;
  align-items: center;

  input {
    flex: 1;
    border: 1px solid var(--uc-line);
    padding: 10px 14px;
    border-radius: var(--r-xs);
    font-size: 12px;
  }
`;
