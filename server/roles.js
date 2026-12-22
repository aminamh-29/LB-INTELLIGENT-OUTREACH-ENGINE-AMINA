// The three roles, checked in one place for every change.
//   operator: researches companies, writes, sends what has been approved
//   reviewer: approves or rejects, and may correct the wording first
//   admin:    everything, plus settings, users and deleting (see requireAdmin)
//   pending:  signed up on the login page; cannot sign in until an admin gives a real role
export const ROLES = ['admin', 'operator', 'reviewer', 'pending']

const APPROVAL = [/^\/engine\/drafts\/\d+\/decision$/, /^\/touches\/\d+\/review$/, /^\/leads\/\d+\/review$/]
// what a reviewer may change besides approving; anything not listed is refused
const REVIEWER = [/^\/me\/password$/, /^\/engine\/drafts\/\d+$/, /^\/engine\/runs\/\d+\/draft$/, /^\/touches\/\d+$/, /^\/touches\/\d+\/regenerate$/,
  /^\/leads\/\d+\/notes$/, /^\/leads\/\d+\/apply-template$/, /^\/email\/preview$/]

export function enforceRole(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.user.role === 'admin') return next()
  const url = req.path.replace(/\/+$/, '').toLowerCase(), role = req.user.role
  const approval = APPROVAL.some((re) => re.test(url))
  if (role === 'reviewer' && (approval || REVIEWER.some((re) => re.test(url)))) return next()
  if (role === 'operator' && !approval) return next()
  res.status(403).json({ error: approval ? 'Only a reviewer or an admin can approve or reject' : 'Your role does not allow this' })
}
