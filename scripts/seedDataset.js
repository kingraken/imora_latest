import { constructionKnowledge } from "../data/constructionKnowledge.js";
import { prisma } from "../repositories/prismaClient.js";
import { seedDefaultMaterialPrices } from "../repositories/priceRepository.js";

const materialNorms = constructionKnowledge.materialNorms || [];

await seedDefaultMaterialPrices(materialNorms);

const materialsCount = await prisma.material.count();
const pricesCount = await prisma.priceHistory.count();

console.log(`Dataset seed tayyor: ${materialsCount} material, ${pricesCount} price history row.`);

await prisma.$disconnect();
