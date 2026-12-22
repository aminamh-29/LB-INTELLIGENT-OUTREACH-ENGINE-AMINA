// Adds (or resets the password of) a portal login:  npm run add-user -- friend@example.com "Friend" [--admin | --reviewer]   (default: operator)
import { q } from './db.js'
import './engine/store.js'
import { hashPassword, newPassword } from './auth.js'

const flag = ['--admin', '--reviewer'].find((f) => process.argv.includes(f))
const [email, name = 'Teammate'] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || '')) {
  console.error('Usage: npm run add-user -- friend@example.com "Friend"')
  process.exit(1)
}
const password = newPassword()
q.run(`INSERT INTO users(email,name,pass_hash,role) VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET pass_hash=excluded.pass_hash, name=excluded.name`, email.toLowerCase(), name, hashPassword(password), flag ? flag.slice(2) : 'operator')
console.log(`\nLogin for ${email.toLowerCase()}\nPassword: ${password}\nShare it privately. Run the same command again to change it.\n`)
