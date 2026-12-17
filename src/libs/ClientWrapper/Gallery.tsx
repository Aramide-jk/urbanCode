"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";
import ClientWorkspaceShell from "@/layouts/ClientWorkspaceShell";
import { Pill, Button, Card } from "@/components";
import { MOCK_SITE_PHOTOS } from "@/constants/mockData";
import type { IPhotoComment, ISitePhoto } from "@/types";

const CommentStrip = styled.div<{ $isClient?: boolean }>`
  background: ${(p) => (p.$isClient ? "#F4F7FA" : "#FAF6EE")};
  border-left: 3px solid ${(p) => (p.$isClient ? "var(--uc-blue-badge)" : "var(--uc-wine)")};
  padding: 8px 12px;
  border-radius: var(--r-xs);
  font-size: 11px;
  line-height: 1.5;
  margin-bottom: 8px;

  strong {
    color: var(--uc-navy);
    display: block;
    font-size: 10px;
    margin-bottom: 2px;
  }

  .time {
    font-size: 8px;
    color: var(--uc-grey);
    margin-top: 3px;
  }
`;

export default function ClientGallery() {
  const [photos, setPhotos] = useState<ISitePhoto[]>(MOCK_SITE_PHOTOS.filter((p) => p.isApprovedForClient));
  const [activePhotoId, setActivePhotoId] = useState<string>(photos[0]?.id || "");
  const [commentText, setCommentText] = useState<string>("");

  useEffect(() => {
    const requestedPhoto = new URLSearchParams(window.location.search).get("photo");
    if (requestedPhoto && photos.some((photo) => photo.id === requestedPhoto)) setActivePhotoId(requestedPhoto);
  }, [photos]);

  const activePhoto = photos.find((p) => p.id === activePhotoId) || photos[0];

  const handlePostComment = () => {
    if (!commentText.trim()) return;

    const newComment: IPhotoComment = {
      id: "c-" + Date.now(),
      author: "Alhaji Bello (You)",
      role: "Project Owner",
      text: commentText.trim(),
      createdAt: "Just now",
      isClient: true,
    };

    setPhotos((prev) =>
      prev.map((item) =>
        item.id === activePhoto.id
          ? { ...item, comments: [...item.comments, newComment] }
          : item
      )
    );
    setCommentText("");
  };

  return (
    <ClientWorkspaceShell
      title="Site progress"
      subtitle="Browse approved project updates and leave a question for the team."
    >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: "24px" }}>
        {/* ACTIVE PHOTO INSPECTION VIEWER */}
        <Card>
          <div
            style={{
              height: "clamp(210px, 48vw, 360px)",
              backgroundImage: `url(${activePhoto.imageUrl})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              borderRadius: "var(--r-xs)",
              position: "relative",
              border: "1px solid var(--uc-line)",
            }}
          >
            <div style={{ position: "absolute", top: "12px", left: "12px", display: "flex", gap: "6px" }}>
              <Pill tone="green">Approved update</Pill>
              <Pill tone="navy">{activePhoto.date}</Pill>
              <Pill tone="navy">Demo image</Pill>
            </div>
          </div>

          <div style={{ marginTop: "16px" }}>
            <h2 style={{ fontSize: "20px", marginBottom: "6px" }}>{activePhoto.title}</h2>
            <p style={{ fontSize: "12px", color: "var(--uc-grey)", lineHeight: 1.6 }}>
              {activePhoto.description}
            </p>
            <div style={{ fontSize: "10px", color: "var(--uc-grey)", marginTop: "8px" }}>
              Uploaded by: <strong>{activePhoto.uploadedBy}</strong> ({activePhoto.role})
            </div>
          </div>
        </Card>

        {/* COMMENTS THREAD ATTACHED TO ACTIVE PHOTO */}
        <Card>
          <h3 style={{ fontSize: "15px", marginBottom: "4px" }}>
            Direct Photo Comments ({activePhoto.comments.length})
          </h3>
          <p style={{ fontSize: "10px", color: "var(--uc-grey)", marginBottom: "16px" }}>
            Ask a question or request verification specifically about this element.
          </p>

          <div style={{ maxHeight: "280px", overflowY: "auto", marginBottom: "14px" }}>
            {activePhoto.comments.length === 0 ? (
              <div style={{ padding: "20px", textAlign: "center", fontSize: "11px", color: "var(--uc-grey)", background: "#fafafa", borderRadius: "var(--r-xs)" }}>
                No comments on this photo yet. Post a question below.
              </div>
            ) : (
              activePhoto.comments.map((c) => (
                <CommentStrip key={c.id} $isClient={c.isClient}>
                  <strong>{c.author} ({c.role}):</strong>
                  {c.text}
                  <div className="time">{c.createdAt}</div>
                </CommentStrip>
              ))
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <textarea
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Write a comment or question about this photo..."
              style={{
                width: "100%",
                padding: "10px 12px",
                border: "1px solid var(--uc-line)",
                borderRadius: "var(--r-xs)",
                fontSize: "12px",
                minHeight: "70px",
                fontFamily: "inherit",
              }}
            />
            <Button variant="primary" size="sm" onClick={handlePostComment}>
              Post Comment to Project Team
            </Button>
          </div>
        </Card>
      </div>

      {/* THUMBNAIL SWITCHER GALLERY */}
      <Card style={{ marginTop: "24px" }}>
        <h3 style={{ fontSize: "15px", marginBottom: "12px" }}>Browse All Verified Site Photos</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "12px" }}>
          {photos.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActivePhotoId(p.id)}
              style={{
                textAlign: "left",
                font: "inherit",
                padding: 0,
                width: "100%",
                border: activePhotoId === p.id ? "2px solid var(--uc-wine)" : "1px solid var(--uc-line)",
                borderRadius: "var(--r-xs)",
                overflow: "hidden",
                cursor: "pointer",
                background: "#fff",
              }}
            >
              <div
                style={{
                  height: "110px",
                  backgroundImage: `url(${p.imageUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              />
              <div style={{ padding: "8px" }}>
                <b style={{ fontSize: "11px", color: "var(--uc-navy)", display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {p.title}
                </b>
                <span style={{ fontSize: "9px", color: "var(--uc-grey)" }}>
                  {p.comments.length} comments
                </span>
              </div>
            </button>
          ))}
        </div>
      </Card>
    </ClientWorkspaceShell>
  );
}
