"use client";

import styled from "styled-components";
import ClientWorkspaceShell from "@/layouts/ClientWorkspaceShell";
import { Pill, Button, Card } from "@/components";
import { MOCK_DOCUMENTS } from "@/constants/mockData";

const DocTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;

  th,
  td {
    padding: 12px 14px;
    text-align: left;
    border-bottom: 1px solid var(--uc-line);
  }

  th {
    background: #fbfbfb;
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: var(--uc-grey);
    font-weight: 700;
  }
`;

export default function ClientDocuments() {
  return (
    <ClientWorkspaceShell
      title="Project documents"
      subtitle="Drawings, technical documents and formal information requests."
      actions={
        <Button variant="primary" size="sm" onClick={() => alert("New Information Request (RFI) modal opened.")}>
          + New Information Request (RFI)
        </Button>
      }
    >
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
          <h3 style={{ fontSize: "16px" }}>Official Document Repository</h3>
          <span style={{ fontSize: "10px", color: "var(--uc-grey)" }}>All files signed & stamped</span>
        </div>

        <DocTable>
          <thead>
            <tr>
              <th>Document Name</th>
              <th>Discipline</th>
              <th>Revision</th>
              <th>Date Released</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {MOCK_DOCUMENTS.map((doc) => (
              <tr key={doc.id}>
                <td>
                  <strong>{doc.title}</strong>
                  {doc.sheetNumber && (
                    <div style={{ fontSize: "9px", color: "var(--uc-grey)" }}>{doc.sheetNumber}</div>
                  )}
                </td>
                <td>{doc.discipline}</td>
                <td>{doc.revision}</td>
                <td>{doc.releaseDate}</td>
                <td>
                  <Pill tone={doc.status.includes("Approved") ? "green" : "navy"}>{doc.status}</Pill>
                </td>
                <td>
                  <Button variant="outline" size="sm" onClick={() => alert(`Downloading ${doc.title}...`)}>
                    Download PDF
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </DocTable>
      </Card>
    </ClientWorkspaceShell>
  );
}
