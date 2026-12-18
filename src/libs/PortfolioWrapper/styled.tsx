"use client";

import styled from "styled-components";

export const PortfolioHero = styled.section`
  padding: 50px 48px;
  background: var(--uc-navy);
  color: #fff;

  .eyebrow { font-size: 9px; text-transform: uppercase; letter-spacing: .22em; color: #e4cad0; font-weight: 700; margin-bottom: 10px; }
  h1 { color: #fff; font-size: clamp(32px, 4vw, 48px); line-height: 1.14; max-width: 760px; margin-bottom: 12px; }
  p { color: #cbd4dc; font-size: 13px; line-height: 1.7; max-width: 600px; }

  @media (max-width: 600px) {
    padding: 34px 20px 36px;
    h1 { font-size: clamp(30px, 8vw, 36px); max-width: 18ch; }
  }
`;

export const PortfolioSection = styled.section`
  padding: 50px 48px;
  background: var(--uc-cream);

  @media (max-width: 600px) { padding: 26px 20px 42px; }
`;

export const FilterBar = styled.div`
  display: flex;
  gap: 12px;
  border-bottom: 1px solid var(--uc-line);
  padding-bottom: 14px;
  margin-bottom: 24px;
  flex-wrap: wrap;

  @media (max-width: 600px) {
    flex-wrap: nowrap;
    gap: 6px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    &::-webkit-scrollbar { display: none; }
    margin-right: -20px;
    padding-right: 20px;
    padding-bottom: 10px;
    margin-bottom: 18px;
  }

  button {
    background: transparent;
    border: none;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    color: var(--uc-grey);
    cursor: pointer;
    padding: 4px 8px;
    border-radius: var(--r-xs);
    font-weight: 500;
    transition: all 0.15s ease;

    @media (max-width: 600px) {
      flex: 0 0 auto;
      min-height: 44px;
      padding: 0 12px;
      font-size: 11px;
    }

    &:hover {
      color: var(--uc-navy);
    }

    &.active {
      color: var(--uc-wine);
      font-weight: 700;
      background: var(--uc-wine-wash);
    }
  }
`;

export const ProjectsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;

  .project-card {
    background: var(--uc-paper);
    border: 1px solid var(--uc-line);
    border-radius: var(--r-xs);
    overflow: hidden;
    cursor: pointer;
    transition: transform 0.2s ease, box-shadow 0.2s ease;

    &:hover {
      transform: translateY(-3px);
      box-shadow: var(--shadow-md);
    }

    &:focus-visible { outline: 2px solid var(--uc-wine); outline-offset: 3px; }

    .media {
      height: 200px;
      background-size: cover;
      background-position: center;
      position: relative;
    }

    .body {
      padding: 16px;

      h3 {
        font-size: 17px;
        margin: 6px 0 2px;
        color: var(--uc-navy);
      }

      small {
        font-size: 9px;
        text-transform: uppercase;
        letter-spacing: 0.1em;
        color: var(--uc-grey);
        display: block;
      }

      .view-project { display: block; margin-top: 13px; color: var(--uc-wine); font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
    }
  }

  @media (max-width: 860px) {
    grid-template-columns: repeat(2, 1fr);
  }

  @media (max-width: 540px) {
    grid-template-columns: 1fr;
    gap: 16px;
    .project-card .media { height: auto; aspect-ratio: 16 / 10; }
    .project-card .body { padding: 14px 16px 16px; }
  }
`;

export const FactsMatrix = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  border-top: 1px solid var(--uc-line);
  border-bottom: 1px solid var(--uc-line);
  margin: 28px 0;

  .fact {
    padding: 18px 12px;
    border-right: 1px solid var(--uc-line);

    &:last-child {
      border-right: none;
    }

    small {
      display: block;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: var(--uc-grey);
      margin-bottom: 4px;
    }

    strong {
      display: block;
      font-size: 14px;
      color: var(--uc-navy);
    }
  }

  @media (max-width: 768px) {
    grid-template-columns: repeat(2, 1fr);
    .fact:nth-child(2) {
      border-right: none;
    }
  }
`;
