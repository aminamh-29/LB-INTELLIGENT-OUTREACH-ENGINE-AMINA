// Which buttons to show. The server enforces the same rules (server/roles.js).
let role = ''
export const setRole = (r: string) => { role = r }
/** Research, contacts and sending. */
export const canWork = () => role === 'admin' || role === 'operator'
/** Approving and rejecting. */
export const canApprove = () => role === 'admin' || role === 'reviewer'
