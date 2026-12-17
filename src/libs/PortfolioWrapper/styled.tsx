"use client";

import styled from "styled-components";

export const FilterBar = styled.div`
  display: flex;
  gap: 12px;
  border-bottom: 1px solid var(--uc-line);
  padding-bottom: 14px;
  margin-bottom: 24px;
  flex-wrap: wrap;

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
    }
  }

  @media (max-width: 860px) {
    grid-template-columns: repeat(2, 1fr);
  }

  @media (max-width: 540px) {
    grid-template-columns: 1fr;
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
