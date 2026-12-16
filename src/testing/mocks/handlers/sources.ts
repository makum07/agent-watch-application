import { http, HttpResponse } from 'msw';
import { db } from '../db';

// Mirrors src/app/api/v2/sources/route.ts and [id]/route.ts.

function slugify(label: string) {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const sourcesHandlers = [
  http.get('*/api/v2/sources', () =>
    HttpResponse.json({ sources: db.sources }),
  ),

  http.post('*/api/v2/sources', async ({ request }) => {
    const { label, path } = (await request.json()) as {
      label: string;
      path: string;
    };
    const id = slugify(label);
    if (db.sources.some((s) => s.id === id)) {
      return HttpResponse.json(
        { error: `A source named "${label}" already exists` },
        { status: 400 },
      );
    }
    db.sources = [
      ...db.sources,
      {
        id,
        label: label.trim(),
        path: path.trim(),
        available: false,
        removable: true,
      },
    ];
    return HttpResponse.json({ sources: db.sources });
  }),

  http.delete('*/api/v2/sources/:id', ({ params }) => {
    const source = db.sources.find((s) => s.id === params.id);
    if (!source?.removable) {
      return HttpResponse.json(
        { error: 'This source is not removable' },
        { status: 400 },
      );
    }
    db.sources = db.sources.filter((s) => s.id !== params.id);
    return HttpResponse.json({ sources: db.sources });
  }),
];
