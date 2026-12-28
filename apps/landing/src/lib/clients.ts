export type Client = { name: string; cuit: string; receipts: number };

/**
 * The 40 clients of the example. Names and CUITs are invented, and every CUIT has a wrong check
 * digit on purpose, so none of them can belong to a real person (clients.test.ts keeps it so).
 */
export const clients: Client[] = [
  { name: "Ferreyra, Martín", cuit: "20-24000000-0", receipts: 9 },
  { name: "Las Tipas SA", cuit: "30-74210655-9", receipts: 16 },
  { name: "Distribuidora Los Álamos SRL", cuit: "30-71183466-1", receipts: 23 },
  { name: "Benítez, Raúl", cuit: "20-25132251-3", receipts: 30 },
  { name: "Quiroga, Lucía", cuit: "27-25509668-7", receipts: 14 },
  { name: "Panificadora San Cayetano SA", cuit: "30-71458666-9", receipts: 21 },
  { name: "Ledesma, Andrea", cuit: "27-26264502-5", receipts: 28 },
  { name: "Ibarra, Nicolás", cuit: "20-26641919-0", receipts: 12 },
  { name: "Aguirre, Silvina", cuit: "27-27019336-2", receipts: 19 },
  { name: "Transportes del Litoral SAS", cuit: "30-71825597-7", receipts: 26 },
  { name: "Domínguez, Héctor", cuit: "20-27774171-9", receipts: 10 },
  { name: "Paz, Mariana", cuit: "27-28151587-6", receipts: 17 },
  { name: "Acosta, Diego", cuit: "20-28529004-1", receipts: 24 },
  { name: "Romero, Valeria", cuit: "27-28906422-9", receipts: 31 },
  { name: "Molina, Sergio", cuit: "20-29283838-9", receipts: 15 },
  { name: "Cabrera, Julieta", cuit: "27-29661255-0", receipts: 22 },
  { name: "Herrera, Pablo", cuit: "20-30038672-7", receipts: 29 },
  { name: "Luna, Florencia", cuit: "27-30416089-2", receipts: 13 },
  { name: "Ojeda, Ramiro", cuit: "20-30793506-8", receipts: 20 },
  { name: "Vera, Gustavo", cuit: "20-31170923-4", receipts: 27 },
  { name: "Ríos, Camila", cuit: "27-31548340-5", receipts: 11 },
  { name: "Peralta, Esteban", cuit: "20-31925757-0", receipts: 18 },
  { name: "Godoy, Natalia", cuit: "27-32303174-2", receipts: 25 },
  { name: "Vega, Tomás", cuit: "20-32680591-4", receipts: 9 },
  { name: "Ramos, Daniela", cuit: "27-33058008-5", receipts: 16 },
  { name: "Ponce, Federico", cuit: "20-33435425-5", receipts: 23 },
  { name: "Medina, Carla", cuit: "27-33812842-4", receipts: 30 },
  { name: "El Ceibo SRL", cuit: "30-73476792-9", receipts: 14 },
  { name: "Suárez, Matías", cuit: "20-34567676-9", receipts: 21 },
  { name: "Funes, Agustina", cuit: "27-34945093-0", receipts: 28 },
  { name: "Ferrari, Leandro", cuit: "20-35322510-5", receipts: 12 },
  { name: "Córdoba, Rocío", cuit: "27-35699928-9", receipts: 19 },
  { name: "Moyano, Iván", cuit: "20-36077344-4", receipts: 26 },
  { name: "Arias, Belén", cuit: "27-36454761-3", receipts: 10 },
  { name: "Bustos, Ariel", cuit: "20-36832178-0", receipts: 17 },
  { name: "Sosa, Carolina", cuit: "27-24377417-5", receipts: 3 },
  { name: "Nieto, Soledad", cuit: "20-37587012-8", receipts: 31 },
  { name: "Carrizo, Joaquín", cuit: "20-37964429-7", receipts: 15 },
  { name: "Leiva, Micaela", cuit: "27-38341846-8", receipts: 22 },
  { name: "Villalba, Cristian", cuit: "20-38719263-0", receipts: 29 },
];

/** The client whose file answers the first message: her row in the list opens into it. */
export const carolina = client("Sosa, Carolina");
export const losAlamos = client("Distribuidora Los Álamos SRL");
export const raul = client("Benítez, Raúl");

export const carolinaRow = clients.indexOf(carolina);

/** The CUIT as the file names have it: only digits. */
export const digits = (cuit: string) => cuit.replaceAll("-", "");

function client(name: string): Client {
  const found = clients.find((item) => item.name === name);
  if (!found) throw new Error(`There is no client named ${name}`);
  return found;
}
