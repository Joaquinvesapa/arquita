# Landing

How the public site (`apps/landing`, port 3000, `arquita.com.ar`) is built, for anyone who changes
its text, scenes or motion. Written from the code on 2026-12-28. Colors and components come from the
[design system](design-system.md).

It is one page that a visitor scrolls: 40 clients entered one by one today, one launch for all of
them, the files ready, and the clients' messages answered.

## The two buttons

Both are in `apps/landing/src/components/actions.tsx`, and their destinations in
`apps/landing/src/links.ts`.

| Button          | Goes to                                                              |
| --------------- | -------------------------------------------------------------------- |
| Ingresar        | `LOGIN_URL`: `/login` of the app, on `NEXT_PUBLIC_APP_URL`           |
| Quiero probarlo | Nowhere for now, on purpose: `TRY_URL` is `null` (owner, 2026-12-28) |

While `TRY_URL` is `null` the button is drawn but takes neither the mouse nor the focus. Setting a
URL there turns it into a link in both places where it appears.

## Scenes

`apps/landing/src/app/page.tsx` puts them in this order. Each one is a component in
`src/components/` with its stylesheet in `src/styles/`.

| Component  | What it shows                                              | Name in the index        |
| ---------- | ---------------------------------------------------------- | ------------------------ |
| `Hero`     | The mark, one sentence and the two buttons                 | Inicio                   |
| `Pile`     | The 40 clients piling up, and then one sheet               | Así es hoy, Una sola vez |
| `Run`      | A drawing of the app running one gestión for the 40        | La gestión               |
| `Messages` | Clients asking for something, and the files to answer with | Los mensajes             |
| `Keys`     | How the claves fiscales are kept                           | Las claves               |
| `End`      | The result and the two buttons again                       | Empezar                  |

Two components belong to no scene:

- `Journey`: the index at the right and the trips of the links. It is the only client component.
- `Way`: the line that joins the scenes. Its shapes are computed in `src/lib/way.ts`.

## The still page and the journey

Every scene is written first as a still page, complete and in the normal flow. The journey, where
the scroll moves the scenes with CSS, is added on top only when all of this is true:

- the browser supports `animation-timeline: scroll()`;
- JavaScript is enabled;
- the visitor did not ask for reduced motion;
- the window size fits one of the variants.

The variants (`journey-wide`, `journey-phone`, `journey-tall`) and their sizes are in
`src/app/globals.css`. Wide starts at 64rem. A phone on its side gets the still page.

`src/styles/stops.css` says where each link arrives and how long the trip takes. The script reads it
from there (`src/lib/traveler.ts`). The wheel, a touch, a click or a key stops a trip.

## Theme

Always light: only that theme was designed. There is no `ThemeProvider`, and the viewport asks for
`only light` (`src/app/layout.tsx`).

## Example data

The 40 clients are in `src/lib/clients.ts`. Names and CUITs are invented, and every CUIT has a wrong
check digit so it cannot belong to anyone. `src/lib/clients.test.ts` fails if a CUIT there is valid
or if one is written anywhere else in the page.

## Check a change

```bash
pnpm --filter @arquita/landing dev
pnpm --filter @arquita/landing test
```

Look at it on a desktop, on a phone, and with reduced motion on.

## Not documented yet

The design was approved (issue #188) but it is not in `design/`, and where it is kept is not
decided.
