"use client";

import styled from "styled-components";

export const HeroSection = styled.section`
  min-height: 480px;
  background: linear-gradient(
      90deg,
      rgba(9, 29, 49, 0.9) 0%,
      rgba(9, 29, 49, 0.45) 55%,
      rgba(9, 29, 49, 0.1) 100%
    ),
    url("/urbancode-assets/residence.png") center/cover;
  display: flex;
  align-items: center;
  padding: 70px 48px;
  color: #ffffff;

  @media (max-width: 768px) {
    padding: 40px 20px;
    min-height: 380px;
  }
`;

export const HeroCopy = styled.div`
  max-width: 540px;

  .eyebrow {
    font-size: 9px;
    letter-spacing: 0.24em;
    text-transform: uppercase;
    color: #e4c4cb;
    margin-bottom: 14px;
    font-weight: 700;
  }

  h1 {
    font-size: clamp(36px, 5vw, 54px);
    line-height: 1.05;
    margin-bottom: 18px;
    color: #ffffff;
  }

  p {
    font-size: 13px;
    line-height: 1.7;
    color: #edf1f4;
    margin-bottom: 26px;
  }

  .actions {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
  }
`;

export const CredibilityBand = styled.section`
  background: var(--uc-navy);
  color: #ffffff;
  padding: 56px 48px;

  .eyebrow {
    color: #d1b8bf;
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.22em;
    font-weight: 700;
    margin-bottom: 10px;
  }

  h2 {
    color: #ffffff;
    font-size: clamp(26px, 3.5vw, 36px);
    margin-bottom: 12px;
  }

  .lede {
    font-size: 13px;
    color: #cbd4dc;
    max-width: 620px;
    line-height: 1.7;
  }

  @media (max-width: 768px) {
    padding: 36px 20px;
  }
`;

export const StatsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  border-top: 1px solid rgba(255, 255, 255, 0.2);
  margin-top: 36px;

  .stat {
    padding: 22px 12px;
    border-right: 1px solid rgba(255, 255, 255, 0.15);

    &:last-child {
      border-right: none;
    }

    strong {
      display: block;
      font-family: var(--font-serif);
      font-size: 34px;
      font-weight: 400;
      color: #ffffff;
      line-height: 1;
      margin-bottom: 6px;
    }

    span {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #cad3dc;
    }
  }

  @media (max-width: 768px) {
    grid-template-columns: repeat(2, 1fr);
    .stat:nth-child(2) {
      border-right: none;
    }
  }
`;

export const SelectedWorkSection = styled.section`
  padding: 60px 48px;
  background: var(--uc-paper);

  .eyebrow {
    font-size: 9px;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--uc-wine);
    margin-bottom: 10px;
    font-weight: 700;
  }

  h2 {
    font-size: clamp(26px, 3.5vw, 34px);
    margin-bottom: 24px;
  }

  @media (max-width: 768px) {
    padding: 36px 20px;
  }
`;

export const ProjectMosaic = styled.div`
  display: grid;
  grid-template-columns: 1.35fr 1fr 1fr;
  gap: 14px;
  margin-top: 24px;

  .tile {
    min-height: 200px;
    position: relative;
    background-size: cover;
    background-position: center;
    border-radius: var(--r-xs);
    overflow: hidden;
    cursor: pointer;

    &:first-child {
      grid-row: span 2;
      min-height: 414px;
    }

    .caption {
      position: absolute;
      inset: auto 0 0;
      padding: 32px 18px 18px;
      background: linear-gradient(transparent, rgba(9, 29, 49, 0.9));
      color: #ffffff;

      b {
        font-family: var(--font-serif);
        font-size: 17px;
        font-weight: 400;
        display: block;
        margin-bottom: 2px;
      }

      span {
        font-size: 9px;
        text-transform: uppercase;
        letter-spacing: 0.12em;
        color: #e4cad0;
      }
    }
  }

  @media (max-width: 860px) {
    grid-template-columns: 1fr;
    .tile:first-child {
      grid-row: auto;
      min-height: 220px;
    }
  }
`;
