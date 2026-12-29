import { query } from '../config/database.js';

// Customers are in `profiles`, the vendor is in `vendor_profile`.
// The table decides the role, so a customer can never become a vendor.
const TABLES = { customer: 'profiles', vendor: 'vendor_profile' };
const COLUMNS = 'id, email, full_name, phone, password_hash, created_at, updated_at';

const findAccount = async (column, value) => {
  const result = await query(
    `SELECT ${COLUMNS}, 'customer' AS role FROM profiles WHERE ${column} = $1
     UNION ALL
     SELECT ${COLUMNS}, 'vendor' AS role FROM vendor_profile WHERE ${column} = $1`,
    [value]
  );
  return result.rows[0] || null;
};

/** The customer or vendor with this email, or null. Includes the password hash. */
export const findAccountByEmail = (email) => findAccount('email', email);

/** The customer or vendor with this id, or null. Includes the password hash. */
export const findAccountById = (id) => findAccount('id', id);

/** Save a new password hash. `account` needs `id` and `role`. */
export const savePassword = (account, passwordHash) =>
  query(`UPDATE ${TABLES[account.role]} SET password_hash = $1, updated_at = NOW() WHERE id = $2`, [
    passwordHash,
    account.id,
  ]);

/** Save the name and phone. Returns the updated account without the password hash, or null. */
export const saveDetails = async (account, { fullName, phone }) => {
  const result = await query(
    `UPDATE ${TABLES[account.role]}
     SET full_name = $1, phone = $2, updated_at = NOW()
     WHERE id = $3
     RETURNING id, email, full_name, phone, created_at, updated_at`,
    [fullName, phone, account.id]
  );
  return result.rows[0] ? { ...result.rows[0], role: account.role } : null;
};
