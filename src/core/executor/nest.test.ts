import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm, chmod } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { runInNewContext } from 'node:vm';
import { loadRecipes } from '../loadRecipes.js';
import { execute } from './index.js';
import { validateSteps } from './validate.js';
import appStore from '../../store/app.js';

const mainSource = `import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
`;
const moduleSource = `import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
@Module({
  imports: [],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
`;

// Проверяем сгенерированный код без скачивания Nest и запуска npm install.
// Эти объявления описывают только API, используемый рецептами.
const declarations = `
declare const process: { env: Record<string, string | undefined> };
declare module '@nestjs/common' {
  export enum VersioningType { URI }
  export function Module(options: { imports: unknown[]; controllers: unknown[]; providers: unknown[] }): ClassDecorator;
}
declare module '@nestjs/config' {
  export class ConfigService { get<T = unknown>(key: string): T | undefined; }
  export class ConfigModule { static forRoot(options: { isGlobal: boolean }): unknown; }
}
declare module '@nestjs/core' {
  import { VersioningType } from '@nestjs/common';
  class Application {
    enableVersioning(options: { type: VersioningType; prefix: string; defaultVersion: string }): void;
    listen(port: number | string): Promise<void>;
    get<T>(token: new (...args: never[]) => T): T;
    getUrl(): Promise<string>;
  }
  export const NestFactory: { create(module: unknown): Promise<Application> };
}
declare module '@nestjs/swagger' {
  export class DocumentBuilder {
    setTitle(title: string): this;
    setDescription(description: string): this;
    setVersion(version: string): this;
    build(): unknown;
  }
  export const SwaggerModule: {
    createDocument(app: unknown, config: unknown): unknown;
    setup(path: string, app: unknown, factory: () => unknown): void;
  };
}
`;

test('Nest-рецепты на стандартном проекте', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ff-nest-'));
  const oldRecipes = appStore.RECIPES;
  const oldPath = process.env.PATH;
  const oldLog = process.env.FF_NEST_RUN_LOG;
  t.after(async () => {
    appStore.RECIPES = oldRecipes;
    if(oldPath === undefined) delete process.env.PATH;
    else process.env.PATH = oldPath;
    if(oldLog === undefined) delete process.env.FF_NEST_RUN_LOG;
    else process.env.FF_NEST_RUN_LOG = oldLog;
    await rm(root, { recursive: true, force: true });
  });
  const bin = path.join(root, 'bin');
  await mkdir(bin);
  process.env.PATH = `${bin}${path.delimiter}${oldPath ?? ''}`;
  process.env.FF_NEST_RUN_LOG = path.join(root, 'commands.log');
  for(const command of ['npm', 'npx']) {
    const file = path.join(bin, command);
    await writeFile(file, `#!/bin/sh\nprintf '%s\\n' '${command}' "$@" >> "$FF_NEST_RUN_LOG"\n`);
    await chmod(file, 0o755);
  }
  const recipes = await loadRecipes(fileURLToPath(new URL('../../../recipes/', import.meta.url)));
  const ids = ['nest/new', 'nest/prefix', 'nest/swagger', 'nest/config', 'nest/log-port'];
  for(const id of ids) validateSteps(recipes.get(id)!.recipe.steps);
  const run = async (id: string, projectRoot: string) => execute({ loadedRecipe: recipes.get(id)!, projectRoot });
  async function fixture(name: string, esm = false, crlf = false) {
    const dir = path.join(root, name);
    await mkdir(path.join(dir, 'src'), { recursive: true });
    const format = (text: string) => {
      if(esm) text = text.replace(/(from '\.\/[^']+)(')/g, '$1.js$2');
      return crlf ? text.replaceAll('\n', '\r\n') : text;
    };
    await writeFile(path.join(dir, 'package.json'), JSON.stringify({ ...(esm ? { type: 'module' } : {}), dependencies: { '@nestjs/core': '*' } }));
    await writeFile(path.join(dir, 'src/main.ts'), format(mainSource));
    await writeFile(path.join(dir, 'src/app.module.ts'), format(moduleSource));
    await writeFile(path.join(dir, 'src/app.controller.ts'), 'export class AppController {}');
    await writeFile(path.join(dir, 'src/app.service.ts'), 'export class AppService {}');
    await writeFile(path.join(dir, 'nest-api.d.ts'), declarations);
    return dir;
  }
  async function snapshot(dir: string) {
    return Promise.all(['src/main.ts', 'src/app.module.ts', '.env', '.env.example', '.gitignore'].map(file => readFile(path.join(dir, file), 'utf8')));
  }
  function checkTypes(dir: string) {
    const files = ['src/main.ts', 'src/app.module.ts', 'nest-api.d.ts'].map(file => path.join(dir, file));
    const program = ts.createProgram(files, {
      noEmit: true, strict: true, target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext,
      experimentalDecorators: true, types: [], skipLibCheck: true,
    });
    const errors = ts.getPreEmitDiagnostics(program);
    assert.equal(errors.length, 0, ts.formatDiagnosticsWithColorAndContext(errors, {
      getCanonicalFileName: name => name, getCurrentDirectory: () => dir, getNewLine: () => '\n',
    }));
  }

  async function checkBootstrap(source: string) {
    const calls: string[] = [];
    const messages: string[] = [];
    const ConfigService = class {};
    const app = {
      enableVersioning(options: { prefix: string; defaultVersion: string }) {
        assert.equal(options.prefix, 'api/v');
        assert.equal(options.defaultVersion, '1');
        calls.push('versioning');
      },
      get(token: unknown) {
        assert.equal(token, ConfigService);
        return { get: (key: string) => key === 'PORT' ? '4567' : undefined };
      },
      async listen(port: number) { assert.equal(port, 4567); calls.push('listen'); },
      async getUrl() { assert.ok(calls.includes('listen')); return 'http://localhost:4567'; },
    };
    class DocumentBuilder {
      setTitle() { return this; }
      setDescription() { return this; }
      setVersion() { return this; }
      build() { return {}; }
    }
    const modules: Record<string, unknown> = {
      '@nestjs/common': { VersioningType: { URI: 0 } },
      '@nestjs/config': { ConfigService },
      '@nestjs/core': { NestFactory: { create: async () => app } },
      '@nestjs/swagger': {
        DocumentBuilder,
        SwaggerModule: {
          createDocument() { assert.ok(calls.includes('versioning')); return {}; },
          setup(route: string, application: unknown, factory: () => unknown) {
            assert.equal(route, 'api');
            assert.equal(application, app);
            factory();
            calls.push('swagger');
          },
        },
      },
      './app.module': { AppModule: class {} },
      './app.module.js': { AppModule: class {} },
    };
    const exported: { bootstrap?: () => Promise<void> } = {};
    const compiled = ts.transpileModule(source.replace('bootstrap();', 'export { bootstrap };'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    runInNewContext(compiled, {
      exports: exported,
      require: (name: string) => { assert.ok(name in modules, name); return modules[name]; },
      process: { env: {} },
      console: { log: (message: string) => messages.push(message) },
    });
    await exported.bootstrap!();
    assert.deepEqual(calls, ['versioning', 'swagger', 'listen']);
    assert.deepEqual(messages, ['Приложение запущено: http://localhost:4567']);
  }

  await t.test('new передаёт создание проекта Nest CLI с npm', async () => {
    await run('nest/new', root);
    const args = await readFile(process.env.FF_NEST_RUN_LOG!, 'utf8');
    assert.match(args, /npx\n--yes\n--package\n@nestjs\/cli\nnest\nnew\n--package-manager\nnpm/);
  });

  for(const [name, order, esm, crlf] of [
    ['standard', ['nest/prefix', 'nest/swagger', 'nest/config', 'nest/log-port'], false, false],
    ['reverse', ['nest/config', 'nest/log-port', 'nest/swagger', 'nest/prefix'], true, true],
  ] as const) {
    await t.test(`${name}: совместное и повторное применение, проверка TypeScript`, async () => {
      const dir = await fixture(name, esm, crlf);
      await writeFile(path.join(dir, '.env'), 'PORT=4567\nCUSTOM=keep\n');
      await writeFile(path.join(dir, '.gitignore'), 'node_modules\n');
      for(const id of order) await run(id, dir);
      const before = await snapshot(dir);
      for(const id of order) await run(id, dir);
      assert.deepEqual(await snapshot(dir), before);
      const [main, module, env, example, gitignore] = before as [string, string, string, string, string];
      assert.match(main, /prefix: 'api\/v'/);
      assert.match(main, /defaultVersion: '1'/);
      assert.match(main, /SwaggerModule\.setup\('api', app, documentFactory\)/);
      assert.doesNotMatch(main, /\.addServer\(/);
      assert.match(main, /Number\(app\.get\(ConfigService\)\.get<string>\('PORT'\) \?\? 3000\)/);
      assert.match(main, /await app\.getUrl\(\)/);
      assert.match(module, /ConfigModule\.forRoot\(\{ isGlobal: true \}\)/);
      assert.equal(env, 'PORT=4567\nCUSTOM=keep\n');
      assert.equal(example, 'PORT=3000\n');
      assert.match(gitignore, /^node_modules/);
      assert.match(gitignore, /\.env\n!\.env\.example/);
      checkTypes(dir);
      await checkBootstrap(main);
    });
  }

  await t.test('config сохраняет существующие импорты модулей', async () => {
    const dir = await fixture('existing-imports');
    await writeFile(path.join(dir, 'src/app.module.ts'), moduleSource.replace('imports: []', 'imports: [AppService]'));
    await run('nest/config', dir);
    const module = await readFile(path.join(dir, 'src/app.module.ts'), 'utf8');
    assert.match(module, /ConfigModule\.forRoot[\s\S]*AppService\]/);
    assert.equal(await readFile(path.join(dir, '.env'), 'utf8'), 'PORT=3000\n');
    checkTypes(dir);
  });

  await t.test('prefix и swagger применяются независимо', async () => {
    for(const id of ['nest/prefix', 'nest/swagger']) {
      const dir = await fixture(`independent-${id.split('/')[1]}`);
      await run(id, dir);
      const before = await readFile(path.join(dir, 'src/main.ts'), 'utf8');
      await run(id, dir);
      assert.equal(await readFile(path.join(dir, 'src/main.ts'), 'utf8'), before);
      checkTypes(dir);
    }
  });

  await t.test('log-port требует config; ошибочная структура отклоняется до npm и записи', async () => {
    const dir = await fixture('invalid');
    const before = await readFile(path.join(dir, 'src/main.ts'), 'utf8');
    await assert.rejects(run('nest/log-port', dir), /шаг 2 \(CHECK\): Сначала выполните ff exec nest\/config/);
    assert.equal(await readFile(path.join(dir, 'src/main.ts'), 'utf8'), before);
    await writeFile(path.join(dir, 'src/main.ts'), 'custom bootstrap');
    const commands = await readFile(process.env.FF_NEST_RUN_LOG!, 'utf8');
    await assert.rejects(run('nest/swagger', dir), /шаг 2 \(CHECK\)/);
    await assert.rejects(run('nest/prefix', dir), /шаг 2 \(CHECK\)/);
    assert.equal(await readFile(path.join(dir, 'src/main.ts'), 'utf8'), 'custom bootstrap');
    assert.equal(await readFile(process.env.FF_NEST_RUN_LOG!, 'utf8'), commands);
  });
});
