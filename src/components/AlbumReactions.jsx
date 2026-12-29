import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { timeAgo } from "../utils";
import Avatar from "./Avatar";
import Icon from "./Icon";
import Notice from "./Notice";

const MAX_LENGTH = 500;

/** The like button and the comments under an album. */
export default function AlbumReactions({ album }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [liked, setLiked] = useState(Boolean(album.liked));
  const [likeCount, setLikeCount] = useState(album.likeCount ?? 0);
  const [comments, setComments] = useState(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .get(`/albums/${album.id}/comments`)
      .then((list) => live && setComments(list))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [album.id, user]);

  const toggleLike = async () => {
    // Show the change at once; put it back if the server says no.
    const was = { liked, likeCount };
    setLiked(!liked);
    setLikeCount(likeCount + (liked ? -1 : 1));
    try {
      const res = liked ? await api.del(`/albums/${album.id}/like`) : await api.put(`/albums/${album.id}/like`, {});
      setLiked(res.liked);
      setLikeCount(res.likeCount);
    } catch (e) {
      setLiked(was.liked);
      setLikeCount(was.likeCount);
      setError(e.message);
    }
  };

  const post = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const comment = await api.post(`/albums/${album.id}/comments`, { text: text.trim() });
      setComments((list) => [...(list ?? []), comment]);
      setText("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (comment) => {
    if (!window.confirm("Delete this comment?")) return;
    try {
      await api.del(`/albums/${album.id}/comments/${comment.id}`);
      setComments((list) => list.filter((c) => c.id !== comment.id));
    } catch (err) {
      setError(err.message);
    }
  };

  const count = comments?.length ?? album.commentCount ?? 0;

  return (
    <section className="reactions" aria-labelledby="comments-title">
      <div className="reactions-bar">
        {user ? (
          <button
            type="button"
            className={liked ? "like-btn liked" : "like-btn"}
            aria-pressed={liked}
            onClick={toggleLike}
          >
            <Icon name="heart" size={18} />
            {liked ? "Liked" : "Like"}
          </button>
        ) : (
          <Link to="/login" state={{ from: pathname }} className="like-btn">
            <Icon name="heart" size={18} /> Like
          </Link>
        )}
        <span className="reactions-count">
          {likeCount} {likeCount === 1 ? "like" : "likes"} · {count} {count === 1 ? "comment" : "comments"}
        </span>
      </div>

      <h2 id="comments-title" className="reactions-title">
        Comments
      </h2>

      <Notice>{error}</Notice>

      {comments === null && !error && <p className="muted">Loading comments…</p>}
      {comments?.length === 0 && album.commentsOn && <p className="muted">No comments yet. Say what you liked about these photos.</p>}

      {comments?.length > 0 && (
        <ul className="comment-list">
          {comments.map((c) => (
            <li key={c.id} className="comment">
              <Avatar name={c.author.name} imageId={c.author.avatarId} className="user-avatar comment-avatar" />
              <div className="comment-body">
                <p className="comment-head">
                  <strong>{c.author.name}</strong>
                  <time dateTime={c.createdAt}>{timeAgo(c.createdAt)}</time>
                </p>
                <p className="comment-text">{c.text}</p>
              </div>
              {c.canDelete && (
                <button type="button" className="comment-delete" onClick={() => remove(c)} aria-label="Delete comment">
                  <Icon name="trash" size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {!album.commentsOn ? (
        <p className="muted">{album.clubName} has turned off comments on its albums.</p>
      ) : user ? (
        <form className="comment-form" onSubmit={post}>
          <Avatar name={user.name} imageId={user.avatarId} className="user-avatar comment-avatar" />
          <div className="comment-input">
            <textarea
              rows={2}
              maxLength={MAX_LENGTH}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write a comment…"
              aria-label="Write a comment"
            />
            <div className="comment-actions">
              <small className="muted">
                {text.length}/{MAX_LENGTH}
              </small>
              <button type="submit" className="btn btn-primary btn-small" disabled={busy || !text.trim()}>
                <Icon name="send" size={15} /> {busy ? "Posting…" : "Post"}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <p className="muted">
          <Link to="/login" state={{ from: pathname }}>
            Log in
          </Link>{" "}
          to like and comment.
        </p>
      )}
    </section>
  );
}
