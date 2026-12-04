import path from 'node:path'
import { Config } from '@remotion/cli/config'

Config.setPublicDir('public')
Config.setEntryPoint('remotion/index.ts')
Config.overrideWebpackConfig((current) => ({
  ...current,
  resolve: {
    ...current.resolve,
    alias: {
      ...(current.resolve?.alias ?? {}),
      '@': path.resolve(process.cwd()),
    },
  },
}))
