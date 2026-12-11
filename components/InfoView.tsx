
import React, { useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../src/supabaseClient';
import { 
  Cpu, Shield, Zap, Info, Building2, Target, Wand2, ListChecks, 
  Mail, Phone, ArrowRight, ExternalLink, FileText, Scale, BookOpen,
  ChevronRight, Download, Globe, Award, Users, Briefcase, UserCheck
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface InfoViewProps {
  currentUser: any;
  getGreeting: () => string;
}

const InfoView: React.FC<InfoViewProps> = ({ currentUser, getGreeting }) => {
  const [activeInfo, setActiveInfo] = useState<string | null>(null);

  const legislations = [
    {
      title: "PNSB (Política Nacional de Segurança de Barragens)",
      subtitle: "LEI Nº 12.334, DE 20 DE SETEMBRO DE 2010",
      description: "Estabelece a Política Nacional de Segurança de Barragens destinadas à acumulação de água para quaisquer usos, à disposição final ou temporária de rejeitos e à acumulação de resíduos industriais, cria o Sistema Nacional de Informações sobre Segurança de Barragens e altera a redação do art. 35 da Lei no 9.433, de 8 de janeiro de 1997, e do art. 4o da Lei no 9.984, de 17 de julho de 2000.",
      link: "https://www.planalto.gov.br/ccivil_03/_ato2007-2010/2010/lei/l12334.htm",
      type: "Lei Federal",
      icon: <Scale className="text-blue-500" size={20} />
    },
    {
      title: "RESOLUÇÃO CNRH Nº 241, DE 10 DE SETEMBRO DE 2024",
      subtitle: "Critérios Gerais de Classificação",
      description: "Estabelece critérios gerais de classificação de barragens por dano potencial associado, por volume e por categoria de risco, em atendimento ao art. 7° da Lei n. 12.334, de 20 de setembro de 2010.",
      link: "https://www.gov.br/anm/pt-br/assuntos/barragens/legislacao/cnrh-no-241-2024.pdf",
      type: "Resolução",
      icon: <FileText className="text-emerald-500" size={20} />
    },
    {
      title: "RESOLUÇÃO CEHIDRO Nº 163 DE 11 DE MAIO DE 2023",
      subtitle: "Revoga a Resolução 99",
      description: "Estabelece a periodicidade de execução ou atualização, a qualificação dos responsáveis técnicos, o conteúdo mínimo e o nível de detalhamento do Plano de Segurança da Barragem, das Inspeções de Segurança Regular e Especial, da Revisão Periódica de Segurança de Barragem e do Plano de Ação de Emergência, das Barragens fiscalizadas pela SEMA.",
      link: "http://www.sema.mt.gov.br/site/phocadownload/Portarias_barragens_2021/RESOLUO%20CEHIDRO%20N%20163%20DE%2011%20DE%20MAIO%20DE%202023%20Revoga%20a%20Resoluo%2099.pdf",
      type: "Resolução Estadual",
      icon: <BookOpen className="text-amber-500" size={20} />
    },
    {
      title: "Instrução Normativa nº 08, de 18 de dezembro de 2023",
      subtitle: "Procedimentos de Classificação",
      description: "Dispõe sobre os procedimentos referentes à Classificação quanto à Segurança de Barragens para usos múltiplos, exceto para geração de energia, em corpos hídricos de dominialidade do Estado de Mato Grosso e dá outras providências.",
      link: "http://www.sema.mt.gov.br/site/phocadownload/Barragem/Instruo%20Normativa%20n%2008%20de%2019%20de%20dezembro%20de%202023.pdf",
      type: "Instrução Normativa",
      icon: <Shield className="text-purple-500" size={20} />
    },
    {
      title: "TR 17 - SURH - CLASSIFICAÇÃO DE BARRAGEM",
      subtitle: "Termo de Referência",
      description: "Classificação quanto à Segurança de barragem de acumulação de água para usos múltiplos, exceto para geração de energia, com ou sem captação de água.",
      link: "http://www.sema.mt.gov.br/site/phocadownload/Barragem/TR%2017-%20SURH%20-%20CLASSIFICAO%20DE%20BARRAGEM%20-%20Atualizado%2005.07.2024.pdf",
      type: "Termo de Referência",
      icon: <Award className="text-rose-500" size={20} />
    },
    {
      title: "ANEXO I - REQUERIMENTO PARA CADASTRO SNISB",
      subtitle: "Cadastro Nacional",
      description: "Formulário de requerimento para cadastro no Sistema Nacional de Informações sobre Segurança de Barragens.",
      link: "https://drive.google.com/file/d/1VNem6xR6DHJS_SHuTiMuMHQ3BV-cgBpX/view?usp=sharing",
      type: "Formulário",
      icon: <Download className="text-blue-400" size={20} />
    },
    {
      title: "TR 18 - SURH - Descomissionamento de barragem",
      subtitle: "Termo de Referência",
      description: "Descomissionamento de barragens de acumulação de água para usos múltiplos, exceto para geração de energia, com ou sem captação de água. (Análise quanto a segurança)",
      link: "http://www.sema.mt.gov.br/site/phocadownload/Barragem_2025/TR18%20-%20SURH%20-%20Descomissionamento%20de%20barragem%20-%20Atualizado%2006_10_2025%201.pdf",
      type: "Termo de Referência",
      icon: <Zap className="text-orange-500" size={20} />
    }
  ];

  const [team, setTeam] = useState<{sector: string; icon: React.ReactNode; members: {name: string; role: string}[]}[]>([]);
  const [teamError, setTeamError] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      return;
    }
    let alive = true;
    const sectors = [
      { name: 'SETOR DE CLASSIFICAÇÃO DE BARRAGENS', icon: <ListChecks className="text-emerald-500" size={20} /> },
      { name: 'SETOR DE FISCALIZAÇÃO E MONITORAMENTO', icon: <Shield className="text-blue-500" size={20} /> },
      { name: 'SETOR ADMINISTRATIVO', icon: <Briefcase className="text-amber-500" size={20} /> },
      { name: 'COORDENADOR', icon: <UserCheck className="text-rose-500" size={20} /> },
      { name: 'SETOR NÃO INFORMADO', icon: <Users className="text-slate-500" size={20} /> },
    ];
    const loadTeam = async () => {
      const { data, error } = await supabase.rpc('classifica_public_team');
      if (!alive) return;
      if (error) { setTeamError(true); return; }
      const rows = data || [];
      setTeam(sectors.map((sector) => ({
        sector: sector.name,
        icon: sector.icon,
        members: rows.filter((u: any) => (u.setor || 'SETOR NÃO INFORMADO') === sector.name)
          .map((u: any) => ({ name: u.name, role: u.role })),
      })).filter(group => group.members.length > 0));
      setTeamError(false);
    };
    loadTeam();
    const channel = supabase.channel('classifica-users-info')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, loadTeam)
      .subscribe();
    return () => { alive = false; supabase.removeChannel(channel); };
  }, []);

  return (
    <div className="p-4 sm:p-6 md:p-10 max-w-[1600px] mx-auto w-full space-y-8 sm:space-y-10">
      
      {/* Hero / Header Section - Technical & Modern */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative bg-slate-900 rounded-3xl sm:rounded-[2.5rem] p-6 sm:p-10 md:p-16 overflow-hidden shadow-xl border border-slate-800"
      >
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-96 h-96 bg-emerald-500 rounded-full blur-[120px] opacity-20 pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 -ml-20 -mb-20 w-96 h-96 bg-blue-600 rounded-full blur-[120px] opacity-20 pointer-events-none"></div>
        
        <div className="relative z-10 flex flex-col lg:flex-row justify-between items-center gap-8 sm:gap-12">
          <div className="max-w-3xl text-center lg:text-left">
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 mb-5 sm:mb-6">
              <span className="text-slate-300 text-xs font-bold uppercase tracking-widest border border-slate-700 bg-slate-800/60 px-3.5 py-1.5 rounded-full">Sistema Institucional</span>
            </div>
            
            <div className="mb-3">
              <span className="text-emerald-300 font-medium text-base sm:text-lg">
                Olá <span className="text-white font-bold">{currentUser?.name || 'Analista'}</span>, {getGreeting()}!
              </span>
            </div>
            
            <h1 className="text-4xl sm:text-6xl md:text-7xl font-black text-white tracking-tight mb-5 sm:mb-6 leading-[0.95]">
              Classifica <span className="text-emerald-400">CSB</span>
            </h1>
            
            <p className="text-slate-200 text-base sm:text-xl leading-relaxed font-normal max-w-2xl">
              Plataforma técnica de alta performance para automação, análise e monitoramento da segurança de barragens no estado de Mato Grosso.
            </p>
          </div>
          
          <div className="hidden lg:block relative">
            <div className="absolute inset-0 bg-emerald-500/20 blur-3xl rounded-full"></div>
            <div className="relative p-12 bg-slate-800/40 rounded-[2.5rem] border border-slate-700/60 backdrop-blur-md shadow-inner">
              <Building2 className="text-emerald-400 w-28 h-28 opacity-90" strokeWidth={1.25} />
            </div>
          </div>
        </div>
      </motion.div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10">
        
        {/* Left Column - Info & Features */}
        <div className="lg:col-span-8 space-y-8 sm:space-y-10">
          
          {/* Institutional Info */}
          <motion.div 
            initial={{ opacity: 0, x: -20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            className="bg-white p-6 sm:p-8 rounded-3xl shadow-sm border border-slate-200 relative overflow-hidden group"
          >
            <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-50 rounded-full -mr-16 -mt-16 transition-transform group-hover:scale-150 duration-700"></div>
            <div className="relative z-10">
              <h3 className="text-xl sm:text-2xl font-bold text-slate-900 mb-4 flex items-center gap-3 tracking-tight">
                <div className="p-2 bg-emerald-100 rounded-xl text-emerald-700">
                  <Info size={22} />
                </div>
                Sobre a Instituição
              </h3>
              <p className="text-slate-700 leading-relaxed text-base sm:text-lg font-normal">
                A <strong>Coordenadoria de Segurança de Barragens (CSB)</strong>, setor integrante da <strong>Superintendência de Recursos Hídricos (SURH)</strong> da <strong>Secretaria de Estado de Meio Ambiente (SEMA-MT)</strong>, é responsável por regular e fiscalizar a segurança das estruturas de barramento estaduais. Este sistema foi desenvolvido para padronizar procedimentos, garantir conformidade com a Lei 12.334/2010 e atualizações, e promover a eficiência na gestão hídrica.
              </p>
            </div>
          </motion.div>

          {/* Corpo Técnico Section */}
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h3 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-3 tracking-tight">
                <div className="p-2 bg-emerald-100 rounded-xl text-emerald-700">
                  <Users size={22} />
                </div>
                Corpo Técnico CSB/SURH/SEMA-MT
              </h3>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Equipe Especializada</span>
            </div>

            {teamError ? (
              <p className="bg-amber-50 border border-amber-200 text-amber-900 text-sm p-5 rounded-2xl">Não foi possível carregar a equipe agora. Confira a conexão e se a coluna setor está disponível na tabela users.</p>
            ) : team.length === 0 ? (
              <p className="bg-white border border-slate-200 text-slate-600 text-sm p-5 rounded-2xl">Nenhum usuário ativo cadastrado para exibição.</p>
            ) : <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {team.map((group, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: idx * 0.1 }}
                  className="bg-white p-6 sm:p-7 rounded-3xl border border-slate-200 shadow-sm hover:shadow-md transition-all group relative overflow-hidden"
                >
                  <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
                    {group.icon}
                  </div>
                  
                  <div className="flex items-center gap-3 mb-5">
                    <div className="p-2 bg-slate-100 rounded-lg group-hover:bg-emerald-50 transition-colors shrink-0">
                      {group.icon}
                    </div>
                    <h4 className="font-bold text-slate-900 text-sm tracking-tight uppercase leading-snug">
                      {group.sector}
                    </h4>
                  </div>

                  <div className="space-y-3.5">
                    {group.members.map((member, mIdx) => (
                      <div key={mIdx} className="flex flex-col border-l-2 border-slate-200 pl-3.5 hover:border-emerald-600 transition-colors">
                        <span className="text-slate-900 font-bold text-sm leading-snug">{member.name}</span>
                        <span className="text-slate-600 text-xs font-medium mt-0.5">{member.role}</span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              ))}
            </div>}
          </div>

          {/* Legislations Block */}
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h3 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-3 tracking-tight">
                <div className="p-2 bg-blue-100 rounded-xl text-blue-700">
                  <Scale size={22} />
                </div>
                Legislações e Normativas
              </h3>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Documentação Técnica</span>
            </div>

            <div className="grid grid-cols-1 gap-4">
              {legislations.map((leg, idx) => (
                <motion.a
                  key={idx}
                  href={leg.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: idx * 0.05 }}
                  className="group bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm hover:shadow-lg hover:border-emerald-500/40 transition-all duration-300 flex flex-col sm:flex-row gap-4 sm:gap-5 items-start sm:items-center relative overflow-hidden"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-emerald-500/5 to-blue-500/5 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                  
                  <div className="p-3.5 bg-slate-100 rounded-2xl group-hover:bg-white transition-colors relative z-10 shrink-0">
                    {leg.icon}
                  </div>
                  
                  <div className="flex-1 min-w-0 relative z-10">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
                        {leg.type}
                      </span>
                    </div>
                    <h4 className="font-bold text-slate-900 text-base sm:text-lg group-hover:text-emerald-700 transition-colors tracking-tight leading-snug">
                      {leg.title}
                    </h4>
                    <p className="text-slate-600 text-xs font-bold mt-1 mb-2 uppercase tracking-wide">{leg.subtitle}</p>
                    <p className="text-slate-700 text-sm leading-relaxed line-clamp-3 group-hover:line-clamp-none transition-all duration-300">
                      {leg.description}
                    </p>
                  </div>
                  
                  <div className="p-2.5 bg-slate-100 rounded-full text-slate-600 group-hover:bg-emerald-600 group-hover:text-white transition-all duration-300 relative z-10 self-end sm:self-center shrink-0">
                    <ExternalLink size={18} />
                  </div>
                </motion.a>
              ))}
            </div>
          </div>

          {/* Funcionalidades Principais */}
          <div className="space-y-6">
            <h3 className="text-xl sm:text-2xl font-bold text-slate-900 px-1 flex items-center gap-3 tracking-tight">
              <div className="p-2 bg-emerald-100 rounded-xl text-emerald-700">
                <Wand2 size={22} />
              </div>
              Funcionalidades Principais
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {[
                { 
                  icon: <ListChecks size={24} />, 
                  title: "Seleções pré-definidas", 
                  desc: "Reduz erros humanos com opções padronizadas conforme normas técnicas.",
                  iconClass: "bg-blue-50 text-blue-700 border border-blue-100"
                },
                { 
                  icon: <Cpu size={24} />, 
                  title: "Cálculos automáticos", 
                  desc: "DPA (Dano Potencial Associado) e CRI (Categoria de Risco) processados instantaneamente.",
                  iconClass: "bg-purple-50 text-purple-700 border border-purple-100"
                },
                { 
                  icon: <Shield size={24} />, 
                  title: "Enquadramento PNSB", 
                  desc: "Classificação automática se a barragem se enquadra ou não na Política Nacional de Segurança de Barragens.",
                  iconClass: "bg-emerald-50 text-emerald-700 border border-emerald-100"
                },
                { 
                  icon: <Zap size={24} />, 
                  title: "Otimização total", 
                  desc: "Geração rápida e confiável de documentos técnicos padronizados.",
                  iconClass: "bg-amber-50 text-amber-700 border border-amber-100"
                }
              ].map((item, idx) => (
                <motion.div 
                  key={idx}
                  whileHover={{ y: -3 }}
                  className="bg-white p-6 sm:p-7 rounded-3xl border border-slate-200 shadow-sm hover:shadow-md transition-all hover:border-emerald-200 group"
                >
                  <div className={`w-12 h-12 ${item.iconClass} rounded-2xl flex items-center justify-center mb-5 group-hover:scale-105 transition-transform`}>
                    {item.icon}
                  </div>
                  <h4 className="font-bold text-slate-900 text-lg sm:text-xl mb-2 tracking-tight">{item.title}</h4>
                  <p className="text-slate-600 text-sm sm:text-base leading-relaxed">{item.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column - Sidebar & Contact */}
        <div className="lg:col-span-4 space-y-6 sm:space-y-8">
          
          {/* Development Note - Technical Style */}
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            className="bg-slate-900 rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden border border-slate-800"
          >
            <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-3xl"></div>
            
            <div className="relative z-10 space-y-6">
              <div className="flex items-center gap-4">
                <div className="bg-emerald-600 text-white p-3 rounded-2xl shadow-lg shadow-emerald-600/20 shrink-0">
                  <Cpu size={24} />
                </div>
                <div>
                  <h3 className="text-white font-bold text-xl tracking-tight">Nota Técnica</h3>
                  <p className="text-emerald-400 text-xs font-bold uppercase tracking-wider">Desenvolvimento Nativo</p>
                </div>
              </div>

              <p className="text-slate-200 leading-relaxed text-sm sm:text-base">
                Este ecossistema digital foi concebido e arquitetado por uma <span className="text-white font-bold underline decoration-emerald-400 decoration-2 underline-offset-4">servidora efetiva</span> da SEMA-MT. O projeto une conhecimento jurídico-normativo à engenharia de software de ponta.
              </p>

              <div className="space-y-4">
                {[
                  { label: "Performance", value: "99.9%", barClass: "bg-emerald-500", textClass: "text-emerald-300", width: "99.9%" },
                  { label: "Segurança", value: "AES-256", barClass: "bg-blue-500", textClass: "text-blue-300", width: "95%" }
                ].map((stat, idx) => (
                  <div key={idx} className="space-y-2">
                    <div className="flex justify-between items-end">
                      <span className="text-slate-300 text-xs font-bold uppercase tracking-wider">{stat.label}</span>
                      <span className={`${stat.textClass} text-xs font-mono font-bold tabular-nums`}>{stat.value}</span>
                    </div>
                    <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                      <motion.div 
                        initial={{ width: 0 }}
                        whileInView={{ width: stat.width }}
                        transition={{ duration: 1.5, ease: "easeOut" }}
                        className={`h-full ${stat.barClass} rounded-full`}
                      ></motion.div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-4 bg-slate-800/70 rounded-2xl border border-slate-700">
                <span className="text-white text-xs font-bold uppercase tracking-wider block mb-3">Stack Tecnológica</span>
                <div className="flex flex-wrap gap-2">
                  {['React 19', 'TypeScript', 'Tailwind', 'Vite', 'Supabase'].map(tech => (
                    <span key={tech} className="text-xs font-mono text-slate-200 bg-slate-900 px-2.5 py-1 rounded-md border border-slate-700">{tech}</span>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>

          {/* Contact Block */}
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
            <h3 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-3">
              <div className="p-2 bg-slate-100 rounded-xl text-slate-700">
                <Mail size={20} />
              </div>
              Contato CSB
            </h3>
            
            <div className="space-y-4">
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 hover:border-emerald-500/40 transition-colors group">
                <div className="flex items-center gap-2.5 mb-1.5 text-emerald-700">
                  <Mail size={18} />
                  <span className="text-xs font-bold uppercase tracking-wider">E-mail Oficial</span>
                </div>
                <a href="mailto:csb@sema.mt.gov.br" className="text-sm font-bold text-slate-800 group-hover:text-emerald-700 transition-colors break-all">
                  csb@sema.mt.gov.br
                </a>
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 hover:border-emerald-500/40 transition-colors group">
                <div className="flex items-center gap-2.5 mb-1.5 text-emerald-700">
                  <Phone size={18} />
                  <span className="text-xs font-bold uppercase tracking-wider">Telefone</span>
                </div>
                <span className="text-sm font-bold text-slate-800 tabular-nums">
                  (65) 3613-7257
                </span>
              </div>
            </div>

            <div className="p-5 bg-emerald-50 rounded-2xl border border-emerald-200">
              <h4 className="font-bold text-emerald-900 mb-3 text-xs uppercase tracking-wider">Links Institucionais</h4>
              <ul className="space-y-3">
                {[
                  { label: "Portal SEMA", link: "http://www.sema.mt.gov.br" },
                  { label: "Legislação de Barragens", link: "#" },
                  { label: "Manual do Usuário", link: "#" }
                ].map((link, idx) => (
                  <li key={idx}>
                    <a href={link.link} className="flex items-center justify-between group text-sm font-bold text-emerald-800 hover:text-emerald-950 transition-colors py-0.5">
                      {link.label}
                      <ChevronRight size={16} className="transition-transform group-hover:translate-x-1" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Goal Block */}
          <div className="bg-emerald-700 rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden shadow-lg">
            <div className="absolute top-0 right-0 p-6 opacity-10">
              <Target size={120} />
            </div>
            <h3 className="text-xl font-bold mb-3 flex items-center gap-3 relative z-10">
              <Target size={24} />
              Missão
            </h3>
            <p className="text-emerald-50 text-base sm:text-lg leading-relaxed font-medium relative z-10">
              Garantir a segurança hídrica e ambiental em Mato Grosso através da excelência técnica e inovação tecnológica.
            </p>
          </div>

        </div>
      </div>
    </div>
  );
};

export default InfoView;
