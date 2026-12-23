// Consulta de productos envasados por código de barras en Open Food Facts (base pública).
// Solo se manda el número del código.

export const codigoValido = (codigo) => {
  const limpio = String(codigo).replace(/\D/g, '');
  return limpio.length >= 8 && limpio.length <= 14 ? limpio : null;
};

const num = (v) => (v === undefined || v === null || v === '' || isNaN(Number(v))) ? '' : Math.round(Number(v) * 10) / 10;

// Devuelve los datos para el formulario de alimento nuevo (cada 100 g, con el código) o null si no está
export async function buscarProducto(codigo) {
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${codigo}.json?fields=product_name,brands,nutriments,serving_size`);
  const json = await res.json();
  if (json.status !== 1 || !json.product) return null;
  const p = json.product;
  const n = p.nutriments || {};
  const kcal = n['energy-kcal_100g'] !== undefined ? n['energy-kcal_100g']
    : (n['energy_100g'] !== undefined ? Number(n['energy_100g']) / 4.184 : '');
  const marca = String(p.brands || '').split(',')[0].trim();
  return {
    nombre: [String(p.product_name || '').trim(), marca].filter(Boolean).join(' - ') || `Producto ${codigo}`,
    estado: 'Envasado',
    porcionBase: 100,
    medidaCasera: String(p.serving_size || '').trim(),
    kcal: num(kcal),
    proteinas: num(n.proteins_100g),
    carbos: num(n.carbohydrates_100g),
    grasas: num(n.fat_100g),
    fibra: num(n.fiber_100g),
    azucar: num(n.sugars_100g),
    // Open Food Facts da el sodio en gramos: se guarda en mg
    sodio: n.sodium_100g === undefined || n.sodium_100g === '' ? '' : Math.round(Number(n.sodium_100g) * 1000),
    codigo
  };
}
