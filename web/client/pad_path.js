// pad_path.js — where a phone goes to be a controller (row 2.785): one line of its own, so the phone's page loads none of the TV's half.
export const PAD_PAGE = '/pad.html';
export const padPath = (code) => `${PAD_PAGE}?room=${encodeURIComponent(code)}`;
