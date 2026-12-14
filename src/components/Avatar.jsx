import { imageUrl } from "../api";
import { initials } from "../utils";

/**
 * A round (or rounded) picture: the person's profile picture or the club's logo,
 * or their initials when there is none. The class sets the size and shape.
 */
export default function Avatar({ name, imageId, className = "user-avatar" }) {
  return (
    <span className={imageId ? `${className} has-image` : className} aria-hidden="true">
      {imageId ? <img src={imageUrl(imageId)} alt="" loading="lazy" /> : initials(name)}
    </span>
  );
}
