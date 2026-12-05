// Turn database documents into the JSON shapes the frontend expects.
const idOf = (value) => String(value?._id ?? value);

export const userDto = (u) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  role: u.role,
});

export const clubDto = (club, currentUser) => ({
  id: String(club._id),
  name: club.name,
  description: club.description || "",
  adminId: idOf(club.admin),
  adminName: club.admin?.name ?? "",
  memberCount: club.members.length,
  member: Boolean(currentUser) && club.members.some((m) => String(m) === String(currentUser._id)),
});

export const eventDto = (event) => ({
  id: String(event._id),
  title: event.title,
  description: event.description || "",
  eventDate: new Date(event.eventDate).toISOString(),
  venue: event.venue,
  capacity: event.capacity,
  registeredCount: event.capacity - event.seatsLeft,
  clubId: idOf(event.club),
  clubName: event.club?.name ?? "",
});
