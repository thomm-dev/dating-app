import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/dal";
import {
  ago,
  count,
  DAILY_DAYS,
  dayLabel,
  exactDate,
  loadAdminData,
  number,
  share,
  weekdayLabel,
  type AccessRow,
  type AdminData,
} from "@/lib/admin-metrics";
import { AdminHeader } from "./admin-header";
import { BarChart, MeterList, SegmentedBar, Trend, type BarRow, type Series } from "./charts";
import { Card, DataTable, Empty, Hero, StatTile, TableView } from "./ui";

export const metadata: Metadata = {
  title: "Painel",
  robots: { index: false, follow: false },
};

// Gênero é identidade, então a cor é a mesma no painel inteiro: azul homem, laranja
// mulher, cinza quem não informou. Trocar a ordem aqui troca a leitura de três gráficos
// de uma vez.
const GENDER: Series[] = [
  { key: "men", label: "Homens", color: "var(--viz-men)" },
  { key: "women", label: "Mulheres", color: "var(--viz-women)" },
  { key: "unknown", label: "Não informou", color: "var(--viz-none)" },
];

// Uma só cor por gráfico de uma só série. O coral é a cor da marca e só aparece onde não
// há série para distinguir — assim azul nunca significa duas coisas diferentes na tela.
const ACCENT = "var(--color-coral)";

// Escala de uma cor, do claro ao escuro, na ordem das etapas. É ordinal de propósito: as
// etapas têm ordem, e colorir cada uma com um matiz diferente sugeriria que são
// categorias independentes.
const FUNNEL_STEPS = [1, 2, 3, 4, 5].map((step) => `var(--viz-step-${step})`);

const STATE_LIMIT = 12;

function Dashboard({ data }: { data: AdminData }) {
  const { metrics, daily, sources, access } = data;
  const { totals, leads, active, age, stages } = metrics;

  const signups = totals.signups;

  // Etapas do cadastro. A porcentagem é sempre sobre o total de cadastros, e não sobre a
  // etapa anterior: assim cada linha responde "de tudo que entrou, quanto chegou aqui?",
  // que é a pergunta que se faz olhando o painel.
  const funnel: BarRow[] = [
    { label: "Cadastros", values: [signups] },
    { label: "Perfil completo", values: [totals.onboarded] },
    { label: "Voltou em 7 dias", values: [active.d7] },
    { label: "Instalou o app", values: [totals.installed] },
    { label: "Assinante Pro", values: [totals.pro] },
  ].map((row) => ({
    ...row,
    note: { label: "dos cadastros", value: share(row.values[0], signups) },
  }));

  const bands: BarRow[] = metrics.bands.map((band) => ({
    label: band.band,
    values: [band.men, band.women, band.unknown],
  }));

  const regions: BarRow[] = metrics.regions.map((region) => ({
    label: region.region,
    values: [region.men, region.women, region.unknown],
    note: { label: "dos cadastros", value: share(region.total, signups) },
  }));

  const states: BarRow[] = metrics.states.slice(0, STATE_LIMIT).map((state) => ({
    label: state.uf,
    values: [state.men, state.women, state.total - state.men - state.women],
    note: { label: "com perfil completo", value: count(state.onboarded) },
  }));

  const hidden = Math.max(metrics.states.length - STATE_LIMIT, 0);

  const ratio = totals.women ? totals.men / totals.women : null;

  return (
    <div className="space-y-4 pb-10">
      <Hero
        label="Cadastros"
        value={count(signups)}
        hint={`${count(totals.onboarded)} com perfil completo (${share(totals.onboarded, signups)}) · ${count(
          totals.incomplete,
        )} pararam no meio`}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Acessaram hoje"
          value={count(active.today)}
          hint={`${count(active.d7)} em 7 dias · ${count(active.d30)} em 30`}
        />
        <StatTile
          label="Sumiram"
          value={count(metrics.dormant)}
          hint="perfil completo, sem abrir o app há 7 dias"
          tone={metrics.dormant > 0 ? "alert" : "default"}
        />
        <StatTile
          label="Instalaram o app"
          value={count(totals.installed)}
          hint={`${share(totals.installed, signups)} dos cadastros`}
        />
        <StatTile
          label="Assinantes Pro"
          value={count(totals.pro)}
          hint={`${share(totals.pro, totals.onboarded)} de quem tem perfil completo`}
        />
        <StatTile
          label="Leads da /lp"
          value={count(leads.total)}
          hint={`${count(leads.converted)} criaram conta (${share(leads.converted, leads.total)})`}
        />
        <StatTile
          label="Homens por mulher"
          value={ratio === null ? "—" : number(ratio)}
          hint={`${count(totals.men)} homens · ${count(totals.women)} mulheres`}
        />
        <StatTile
          label="Idade média"
          value={age.avg === null ? "—" : `${number(age.avg)} anos`}
          hint={age.median === null ? undefined : `mediana ${number(age.median)}`}
        />
        <StatTile
          label="Bloqueados"
          value={count(totals.blocked)}
          hint="não aparecem no deck"
        />
      </div>

      <Card
        title="Etapas do cadastro"
        hint="Da base inteira, quanto chegou a cada nível de envolvimento. A queda entre o cadastro e o perfil completo é a mais cara: a conta existe e a pessoa não usa."
      >
        {signups === 0 ? (
          <Empty>Nenhum cadastro ainda.</Empty>
        ) : (
          <>
            <BarChart rows={funnel} series={[{ key: "n", label: "Pessoas", color: FUNNEL_STEPS[0] }]} rowColors={FUNNEL_STEPS} />
            <TableView
              caption="Etapas do cadastro"
              columns={[
                { key: "stage", label: "Etapa" },
                { key: "total", label: "Pessoas", numeric: true },
                { key: "share", label: "% dos cadastros", numeric: true },
              ]}
              rows={funnel.map((row) => [row.label, count(row.values[0]), share(row.values[0], signups)])}
            />
          </>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Novos cadastros por dia" hint={`Últimos ${DAILY_DAYS} dias, em data de Brasília.`}>
          <Trend
            points={daily.map((row) => ({
              label: dayLabel(row.day),
              sublabel: weekdayLabel(row.day),
              value: row.signups,
            }))}
            color={ACCENT}
          />
          <TableView
            caption="Cadastros, perfis completos e leads por dia"
            columns={[
              { key: "day", label: "Dia" },
              { key: "signups", label: "Cadastros", numeric: true },
              { key: "onboarded", label: "Perfis completos", numeric: true },
              { key: "leads", label: "Leads /lp", numeric: true },
            ]}
            rows={[...daily]
              .reverse()
              .map((row) => [dayLabel(row.day), count(row.signups), count(row.onboarded), count(row.leads)])}
          />
        </Card>

        <Card
          title="Pessoas ativas por dia"
          hint="Quem abriu o app no dia. Um acesso por pessoa, não por abertura — reabrir cinco vezes conta uma."
        >
          <Trend
            points={daily.map((row) => ({
              label: dayLabel(row.day),
              sublabel: weekdayLabel(row.day),
              value: row.actives,
            }))}
            color={ACCENT}
          />
          <TableView
            caption="Pessoas ativas por dia"
            columns={[
              { key: "day", label: "Dia" },
              { key: "actives", label: "Ativas", numeric: true },
            ]}
            rows={[...daily].reverse().map((row) => [dayLabel(row.day), count(row.actives)])}
          />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Gênero"
          hint="O equilíbrio entre os dois lados é o que faz o deck ter com quem combinar."
        >
          {signups === 0 ? (
            <Empty>Nenhum cadastro ainda.</Empty>
          ) : (
            <SegmentedBar
              parts={[
                { label: "Homens", value: totals.men, color: GENDER[0].color },
                { label: "Mulheres", value: totals.women, color: GENDER[1].color },
                { label: "Não informou", value: totals.unknown_gender, color: GENDER[2].color },
              ]}
            />
          )}
        </Card>

        <Card
          title="Como as pessoas usam"
          hint="Instalar o app é o que traz a pessoa de volta sem depender de notificação por e-mail."
        >
          {signups === 0 ? (
            <Empty>Nenhum cadastro ainda.</Empty>
          ) : (
            <MeterList
              total={signups}
              rows={[
                { label: "Instalado na tela de início", value: stages.pwa },
                { label: "Só pelo navegador", value: stages.navegador },
                { label: "Cadastro abandonado", value: stages.abandonado, hint: "perfil nunca completado" },
              ]}
            />
          )}
        </Card>
      </div>

      <Card
        title="Faixa de idade"
        hint={
          age.avg === null
            ? "Ninguém informou a data de nascimento ainda."
            : `Média de ${number(age.avg)} anos, mediana de ${number(age.median)}.`
        }
      >
        {signups === 0 ? (
          <Empty>Nenhum cadastro ainda.</Empty>
        ) : (
          <>
            <BarChart rows={bands} series={GENDER} mode="grouped" />
            <TableView
              caption="Faixa de idade por gênero"
              columns={[
                { key: "band", label: "Faixa" },
                { key: "men", label: "Homens", numeric: true },
                { key: "women", label: "Mulheres", numeric: true },
                { key: "unknown", label: "Não informou", numeric: true },
                { key: "total", label: "Total", numeric: true },
              ]}
              rows={metrics.bands.map((band) => [
                band.band,
                count(band.men),
                count(band.women),
                count(band.unknown),
                count(band.total),
              ])}
            />
          </>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Card title="Região do Brasil" hint="Calculada a partir da UF do perfil.">
          {signups === 0 ? (
            <Empty>Nenhum cadastro ainda.</Empty>
          ) : (
            <>
              <BarChart rows={regions} series={GENDER} mode="stacked" />
              <TableView
                caption="Cadastros por região e gênero"
                columns={[
                  { key: "region", label: "Região" },
                  { key: "men", label: "Homens", numeric: true },
                  { key: "women", label: "Mulheres", numeric: true },
                  { key: "total", label: "Total", numeric: true },
                ]}
                rows={metrics.regions.map((region) => [
                  region.region,
                  count(region.men),
                  count(region.women),
                  count(region.total),
                ])}
              />
            </>
          )}
        </Card>

        <Card
          title="Estados"
          hint={
            hidden > 0
              ? `Os ${STATE_LIMIT} maiores. ${
                  hidden === 1 ? "Mais 1 estado aparece" : `Mais ${hidden} estados aparecem`
                } na tabela.`
              : "Do maior para o menor."
          }
        >
          {metrics.states.length === 0 ? (
            <Empty>Ninguém informou o estado ainda.</Empty>
          ) : (
            <>
              <BarChart rows={states} series={GENDER} mode="stacked" />
              <TableView
                caption="Cadastros por estado"
                columns={[
                  { key: "uf", label: "UF" },
                  { key: "total", label: "Cadastros", numeric: true },
                  { key: "men", label: "Homens", numeric: true },
                  { key: "women", label: "Mulheres", numeric: true },
                  { key: "onboarded", label: "Perfil completo", numeric: true },
                ]}
                rows={metrics.states.map((state) => [
                  state.uf,
                  count(state.total),
                  count(state.men),
                  count(state.women),
                  count(state.onboarded),
                ])}
              />
            </>
          )}
        </Card>
      </div>

      <Card
        title="Origem"
        hint="A utm_source que veio na URL do anúncio, como ela chegou. Cada coluna é uma etapa diferente, e nenhuma repete o nome de outra. Atenção ao ler: “direto” não é um canal — é todo mundo que chegou sem parâmetro de campanha na URL, inclusive quem veio de um anúncio e perdeu a origem no caminho."
      >
        {sources.length === 0 ? (
          <Empty>Nenhuma origem registrada ainda.</Empty>
        ) : (
          <DataTable
            caption="Funil por origem de tráfego"
            columns={[
              { key: "source", label: "Origem" },
              { key: "leads", label: "Leads /lp", numeric: true },
              { key: "forms", label: "Formulário", numeric: true },
              { key: "signups", label: "Conta criada", numeric: true },
              { key: "onboarded", label: "Perfil completo", numeric: true },
              { key: "pro", label: "Pro", numeric: true },
            ]}
            rows={sources.map((row) => [
              row.source,
              count(row.leads),
              count(row.forms),
              count(row.signups),
              count(row.onboarded),
              count(row.pro),
            ])}
          />
        )}
      </Card>

      <Card
        title="Quem acessou e quando"
        hint="Último acesso de cada pessoa, do mais recente para o mais antigo. Quem nunca abriu fica no fim."
      >
        {access.length === 0 ? <Empty>Nenhum cadastro ainda.</Empty> : <AccessList rows={access} />}
      </Card>
    </div>
  );
}

/**
 * A lista de acesso. Não é tabela porque no celular ela viraria rolagem horizontal, e é
 * justamente a tela em que este painel vai ser aberto na maior parte das vezes: cada
 * pessoa é uma linha de duas alturas, que no desktop se abre numa linha só.
 */
function AccessList({ rows }: { rows: AccessRow[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((row) => (
        <li key={row.user_id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="flex items-center gap-2 truncate text-sm font-medium text-cream">
              {row.name}
              {row.pro ? (
                <span className="rounded-full bg-coral/15 px-2 py-0.5 text-[10px] font-semibold text-coral">
                  Pro
                </span>
              ) : null}
              {!row.onboarded ? (
                <span className="rounded-full bg-raised px-2 py-0.5 text-[10px] font-semibold text-muted">
                  Perfil incompleto
                </span>
              ) : null}
            </p>
            <p className="mt-0.5 truncate text-xs text-muted">
              {[row.city, row.state].filter(Boolean).join(", ") || "Sem localização"}
              {row.installed ? " · no app" : " · no navegador"}
              {row.days > 0 ? ` · ${row.days} ${row.days === 1 ? "dia" : "dias"} de acesso` : ""}
              {row.streak > 1 ? ` · ${row.streak} seguidos` : ""}
            </p>
          </div>
          <time
            dateTime={row.last_at ?? undefined}
            title={exactDate(row.last_at)}
            className={`shrink-0 text-xs whitespace-nowrap ${row.last_at ? "text-muted" : "text-muted/60"}`}
          >
            {ago(row.last_at)}
          </time>
        </li>
      ))}
    </ul>
  );
}

async function Content() {
  await requireAdmin();
  const data = await loadAdminData();

  if (!data) {
    return (
      <p role="alert" className="rounded-3xl bg-surface p-6 text-center text-sm text-muted">
        Não deu para carregar os números. Atualize a página.
      </p>
    );
  }

  return <Dashboard data={data} />;
}

function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-hidden>
      <div className="h-32 rounded-3xl bg-surface" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="h-24 rounded-2xl bg-surface" />
        ))}
      </div>
      <div className="h-64 rounded-3xl bg-surface" />
      <div className="h-64 rounded-3xl bg-surface" />
    </div>
  );
}

export default function AdminPage() {
  return (
    <main className="pb-safe mx-auto w-full max-w-5xl flex-1 px-5">
      <AdminHeader current="/admin" />
      <Suspense fallback={<DashboardSkeleton />}>
        <Content />
      </Suspense>
    </main>
  );
}
