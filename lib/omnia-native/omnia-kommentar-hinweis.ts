import { registerPlugin } from '@capacitor/core'

type Plugin = {
  aktiviere(options: { token: string; origin: string }): Promise<void>
  zeige(options: { titel: string; text: string }): Promise<void>
}

const OmniaKommentarHinweis = registerPlugin<Plugin>('OmniaKommentarHinweis', {
  web: () =>
    Promise.resolve({
      aktiviere: async () => {},
      zeige: async () => {
        throw new Error('kein natives Plugin')
      },
    }),
})

export async function aktiviereNativ(token: string, origin: string): Promise<void> {
  await OmniaKommentarHinweis.aktiviere({ token, origin })
}

export async function zeigeNativ(titel: string, text: string): Promise<boolean> {
  try {
    await OmniaKommentarHinweis.zeige({ titel, text })
    return true
  } catch {
    return false
  }
}
