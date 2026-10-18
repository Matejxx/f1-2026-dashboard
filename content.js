// Original editorial content for landing pages — hand-written, team-specific,
// factual F1 2026 context. Deliberately NOT a fill-in-the-blank template: each
// entry carries real heritage, base, power-unit and 2026-regulation detail so
// the pages add genuine value beyond the aggregated headlines.
//
// `about` = array of paragraphs rendered under an <h2> on each /team page.

const TEAM_CONTENT = {
  redbull: {
    about: [
      "Red Bull Racing, based in Milton Keynes in the United Kingdom, has been one of the defining forces of modern Formula 1, winning six constructors' championships and powering Max Verstappen to four consecutive drivers' titles between 2021 and 2024. After years as a Honda-powered customer, 2026 marks the team's most significant gamble in its history: it becomes an engine manufacturer in its own right, running the all-new Red Bull Ford Powertrains unit built in-house in partnership with Ford.",
      "For 2026 the squad pairs Verstappen with Isack Hadjar, promoted from the Red Bull junior programme, as the sport resets around new power-unit rules (50% electric power, fully sustainable fuel and no MGU-H) and nimbler, active-aero chassis. Whether Red Bull can deliver a competitive engine on its first attempt is the biggest question of its season, and the news on this page tracks every step of that project alongside Verstappen's title defence."
    ]
  },
  ferrari: {
    about: [
      "Scuderia Ferrari is the oldest and most successful team in Formula 1 and the only constructor to have contested every season since the world championship began in 1950. Operating from its historic Maranello base in Italy, Ferrari has won 16 constructors' titles and 15 drivers' championships, though it has been chasing a first drivers' crown since Kimi Räikkönen in 2007 and a constructors' title since 2008.",
      "The 2026 line-up is among the most glamorous on the grid: Charles Leclerc, the long-term leader of the project, alongside seven-time world champion Lewis Hamilton, who joined from Mercedes in 2025. With a works Ferrari power unit built for the new regulations and Fred Vasseur leading the team, Maranello sees the 2026 reset as its clearest opportunity in years to return to the very front. This page collects the latest Ferrari news as that campaign unfolds."
    ]
  },
  mercedes: {
    about: [
      "Mercedes-AMG Petronas, run from Brackley with its power units built in Brixworth, dominated the first hybrid era like no team before it, taking eight consecutive constructors' championships from 2014 to 2021 and powering Lewis Hamilton to six of his seven titles. Led by Toto Wolff, the team remains one of the sport's benchmark operations even after the ground-effect rules of 2022 ended its run at the top.",
      "For 2026 Mercedes fields George Russell alongside Italian prodigy Andrea Kimi Antonelli, one of the most highly rated rookies in years. Crucially, the 2026 power-unit regulations are seen as home turf: Mercedes is a works engine manufacturer, and the last time the rules changed this dramatically — in 2014 — it built the most dominant package in F1 history. Follow this page for the latest on whether Brixworth can repeat that feat."
    ]
  },
  mclaren: {
    about: [
      "McLaren, based in Woking, is the second-oldest team on the grid and one of the most successful in history, with drivers' titles won by legends including Senna, Prost, Lauda and Hamilton. After a lean spell in the 2010s, the team engineered a remarkable return to the front, winning the constructors' championship in 2024 and establishing itself as a front-runner into 2025.",
      "The 2026 driver pairing of Lando Norris and Oscar Piastri is widely regarded as one of the strongest on the grid, and the team — led by Andrea Stella with Zak Brown as CEO — carries real momentum into the new regulations while running Mercedes power. The challenge now is to sustain that form through the biggest rule change in a generation. This page brings together the latest McLaren news as it tries to do exactly that."
    ]
  },
  astonmartin: {
    about: [
      "Aston Martin, operating from a brand-new factory and wind tunnel at Silverstone, is the vehicle for Lawrence Stroll's ambition to turn a midfield team into a championship contender. The 2026 season is the one the entire project has been building towards: the team becomes a works Honda outfit, taking factory power units from the Japanese manufacturer, and has recruited the most successful designer in F1 history, Adrian Newey, to lead the technical side.",
      "Behind the wheel, two-time world champion Fernando Alonso brings experience and relentless pace alongside Lance Stroll. With a fresh regulation set, a works engine deal and Newey's expertise all arriving together in 2026, expectations around Silverstone have never been higher. The latest Aston Martin news and reaction is collected here."
    ]
  },
  alpine: {
    about: [
      "Alpine is the Formula 1 identity of Renault's works team, run from the historic Enstone factory in Oxfordshire — the same site that built championship-winning cars for Benetton in the mid-1990s and for Renault with Fernando Alonso in 2005 and 2006. The team competes under the Alpine brand as part of the wider Renault group's motorsport programme.",
      "A major change arrives for 2026: Alpine ends its long-running works Renault engine programme and switches to customer Mercedes power units for the new regulations. The driver line-up pairs the experienced Pierre Gasly with Franco Colapinto, and the move to a proven engine supplier is one of the season's key storylines. Keep up with every development on this page."
    ]
  },
  williams: {
    about: [
      "Williams Racing is one of the greatest names in Formula 1 history, a true privateer that won nine constructors' championships and seven drivers' titles with legends such as Mansell, Prost, Hill and Villeneuve. Based in Grove, the team is now under Dorilton Capital ownership and is being methodically rebuilt by team principal James Vowles into a contender once again.",
      "For 2026 Williams fields a notably experienced line-up of Carlos Sainz, a multiple grand prix winner who arrived from Ferrari, and Alex Albon, who has become the cornerstone of the team's revival. Powered by Mercedes, Williams heads into the new regulations with genuine momentum behind its long-term project. This page tracks the team's progress with the latest news."
    ]
  },
  haas: {
    about: [
      "Haas is Formula 1's only American-registered team, founded by industrialist Gene Haas and operating a lean model split between Kannapolis in North Carolina, a UK base in Banbury and a close technical partnership with Ferrari in Maranello. Since its debut in 2016 it has punched above its modest budget by leaning on Ferrari power units and components.",
      "Led by team principal Ayao Komatsu, the 2026 line-up pairs the experienced Esteban Ocon, a grand prix winner, with rising British talent Oliver Bearman. As the sport resets around the new power-unit and chassis rules, Haas aims to keep scoring regularly and establish itself firmly in the midfield. The latest Haas news and results are gathered here."
    ]
  },
  audi: {
    about: [
      "Audi makes its full works entry into Formula 1 in 2026, taking over the Sauber operation based in Hinwil, Switzerland that it has been progressively acquiring. It is one of the biggest stories of the new era: a major German manufacturer committing to build its own power unit for the new regulations and run a complete factory team, with engine work centred in Germany at Neuburg.",
      "The driver line-up blends experience and youth — the vastly experienced Nico Hülkenberg alongside Brazilian rookie Gabriel Bortoleto, the reigning Formula 2 champion and a member of the junior ranks. Audi's arrival is a long-term project, and 2026 is very much the starting point. Follow the team's debut works season with the latest news on this page."
    ]
  },
  racingbulls: {
    about: [
      "Racing Bulls, based in Faenza, Italy, is Red Bull's sister team — the squad previously known as Toro Rosso and then AlphaTauri. It serves as the proving ground of the Red Bull driver programme, the team where talents including Sebastian Vettel, Max Verstappen, Carlos Sainz and Pierre Gasly all cut their teeth before stepping up.",
      "For 2026 the team runs Liam Lawson alongside highly rated rookie Arvid Lindblad, and like its senior sister team it will use Red Bull Ford power under the new regulations. As ever, its role is twofold: score points in the midfield and develop the next generation of Red Bull racers. The latest Racing Bulls news is collected here."
    ]
  },
  cadillac: {
    about: [
      "Cadillac is Formula 1's newest team, entering the grid as the eleventh squad in 2026 with the backing of American automotive giant General Motors. The project — rooted in the TWG and Andretti motorsport effort — represents the sport's most significant expansion in years and a major new American presence alongside the long-established races in Miami, Austin and Las Vegas.",
      "Rather than throw rookies into the deep end, Cadillac opted for a seasoned line-up for its debut: former grand prix winners Valtteri Bottas and Sergio Pérez, both bringing years of front-running experience. The team runs customer power units initially while GM develops its own Cadillac power unit for later in the new era. Follow every step of F1's biggest new-entry story on this page."
    ]
  }
};

module.exports = { TEAM_CONTENT };
