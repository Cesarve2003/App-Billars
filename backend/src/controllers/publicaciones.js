import { AppError, assert } from '../errors.js';
import { normalizePublicationImage } from '../services/imagenes.js';
import {
  cancelTournamentRegistration, createPublication, listFeed, listPublications, readPublicationImage,
  registerTournament, updatePublication, withdrawPublication,
} from '../services/publicaciones.js';
import { createPublicationSchema, updatePublicationSchema } from '../validators/publicaciones.js';

function parseMultipart(value, schema) {
  assert(typeof value === 'string', 400, 'DATOS_REQUERIDOS', 'Incluya el campo multipart «publicacion».');
  try { return schema.parse(JSON.parse(value)); }
  catch (error) {
    if (error instanceof SyntaxError) throw new AppError(400, 'JSON_INVALIDO', 'El campo «publicacion» no contiene JSON válido.');
    throw error;
  }
}

export function createPublicationController({ pool, storage, maxReceiptBytes }) {
  return {
    feed: async (req, res) => res.set('Cache-Control', 'no-store').json(await listFeed(pool, req.actor, req.validatedQuery)),
    registerTournament: async (req, res) => {
      const registration = await registerTournament(pool, {
        actor: req.actor, publicationId: req.params.publicationId,
      });
      res.status(registration.repetida ? 200 : 201).json({ preinscripcion: registration });
    },
    cancelTournamentRegistration: async (req, res) => res.json({ preinscripcion: await cancelTournamentRegistration(pool, {
      actor: req.actor, publicationId: req.params.publicationId,
    }) }),
    list: async (req, res) => res.json(await listPublications(pool, req.actor.tenantId, req.validatedQuery)),
    create: async (req, res) => {
      const input = parseMultipart(req.body.publicacion, createPublicationSchema);
      const image = req.file ? await normalizePublicationImage(req.file, maxReceiptBytes) : null;
      res.status(201).json({ publicacion: await createPublication(pool, storage, { actor: req.actor, input, image }) });
    },
    update: async (req, res) => {
      const input = parseMultipart(req.body.publicacion, updatePublicationSchema);
      const image = req.file ? await normalizePublicationImage(req.file, maxReceiptBytes) : null;
      res.json({ publicacion: await updatePublication(pool, storage, {
        actor: req.actor, publicationId: req.params.publicationId, input, image,
      }) });
    },
    withdraw: async (req, res) => res.json({ publicacion: await withdrawPublication(pool, {
      actor: req.actor, publicationId: req.params.publicationId, input: req.validatedBody,
    }) }),
    image: async (req, res) => {
      const image = await readPublicationImage(pool, storage, req.params.publicationId, req.actor);
      res.set({
        'Content-Type': image.imagen_mime, 'Content-Length': image.buffer.length,
        'Content-Disposition': `inline; filename="publicacion-${image.id}.jpg"`,
        'Cache-Control': 'private, max-age=300',
      });
      res.send(image.buffer);
    },
  };
}
