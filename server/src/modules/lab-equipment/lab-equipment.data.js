const { pool } = require('../../config/db');

const labEquipmentSelect = `
  SELECT lab_equipment, name, total_qty, available_qty, \`condition\`
  FROM lab_equipments`;

async function listLabEquipment() {
  const [rows] = await pool.query(`${labEquipmentSelect} ORDER BY name, lab_equipment`);
  return rows;
}

module.exports = { labEquipmentSelect, listLabEquipment };
