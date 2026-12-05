module.exports = async function transaction(db, action) {
  if (db.transaction) return db.transaction(action);
  const tx = await db.connect();
  try {
    await tx.query('BEGIN');
    const result = await action(tx);
    await tx.query('COMMIT');
    return result;
  } catch (error) {
    await tx.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    tx.release();
  }
};
