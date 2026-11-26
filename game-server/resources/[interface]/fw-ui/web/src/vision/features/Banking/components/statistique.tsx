import { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useT } from "@/i18n";

interface StatistiquesProps {
    data: {
        visible: boolean;
        history: any;
    };
}

const StatistiquesComponent: React.FC<StatistiquesProps> = ({ data }) => {
    const t = useT();
    const [isVisible] = useState(data.visible);
    const [history] = useState(data.history);

    const [w, setW] = useState(window.innerWidth);

    useState(() => {
        const onResize = () => setW(window.innerWidth);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    });

    const tickSize = w < 800 ? 5 : w < 1100 ? 7 : 11;
    const barWidth = w < 800 ? 3 : w < 1100 ? 6 : 12;
    const yAxisWidth = w < 800 ? 22 : w < 1100 ? 30 : 45;
    const chartMargin = w < 800
        ? { top: 3, right: 2, left: -8, bottom: -12 }
        : w < 1100
        ? { top: 5, right: 5, left: -2, bottom: -5 }
        : { top: 10, right: 15, left: 5, bottom: 5 };

    return isVisible ? (
        <div className="statistiques">
            <div className="statistiques__header">
                <div className="statistiques__title">{t('banking.statistics.title')}</div>
                <div className="statistiques__legend">
                    <div className="statistiques__legend__item">
                        <span className="statistiques__legend__dot statistiques__legend__dot--credit" />
                        <span className="statistiques__legend__label">{t('banking.statistics.credit')}</span>
                    </div>
                    <div className="statistiques__legend__item">
                        <span className="statistiques__legend__dot statistiques__legend__dot--debit" />
                        <span className="statistiques__legend__label">{t('banking.statistics.debit')}</span>
                    </div>
                </div>
            </div>
            <ResponsiveContainer width="100%" height={w < 800 ? "94%" : w < 1100 ? "90%" : "88%"}>
                <BarChart
                    data={history}
                    margin={chartMargin}
                >
                    <CartesianGrid strokeDasharray="8 3" vertical={false} stroke="rgba(0,0,0,0.1)" strokeWidth={2} />
                    <XAxis dataKey="name" stroke="#FFFFFF" tick={{ fontSize: tickSize, fill: '#FFFFFF', fontWeight: 300 }} tickLine={false} />
                    <YAxis stroke="#FFFFFF" tick={{ fontSize: tickSize, fill: '#FFFFFF', fontWeight: 300 }} tickLine={false} width={yAxisWidth} />
                    <Tooltip
                        contentStyle={{
                            background: 'linear-gradient(135deg, rgba(0, 0, 0, 0.75), rgba(94, 108, 182, 0.3))',
                            border: '1px solid rgba(94, 108, 182, 0.3)',
                            borderRadius: '4px',
                            padding: '8px 12px',
                            fontFamily: 'Montserrat, serif',
                            fontSize: tickSize,
                            fontWeight: 300,
                            color: 'white',
                        }}
                        itemStyle={{ color: 'white', fontWeight: 300 }}
                        labelStyle={{ color: 'rgba(255,255,255,0.7)', marginBottom: '4px', fontWeight: 400 }}
                        cursor={{ fill: 'rgba(255, 255, 255, 0.05)' }}
                        formatter={(value: number, name: string) => [
                            `${value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}$`,
                            name === 'deposit' ? t('banking.statistics.credit') : t('banking.statistics.debit')
                        ]}
                    />
                    <defs>
                        <linearGradient id="greenGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#33963C" stopOpacity={1} />
                            <stop offset="100%" stopColor="#1EB45A" stopOpacity={0.58} />
                        </linearGradient>
                        <linearGradient id="redGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#BF1F1F" stopOpacity={1} />
                            <stop offset="100%" stopColor="#8E2E2E" stopOpacity={0.5} />
                        </linearGradient>
                    </defs>
                    <Bar dataKey="deposit" fill="url(#greenGradient)" radius={[1, 1, 0, 0]} barSize={barWidth} />
                    <Bar dataKey="withdraw" fill="url(#redGradient)" radius={[1, 1, 0, 0]} barSize={barWidth} />
                </BarChart>
            </ResponsiveContainer>
        </div>
    ) : null;
};

export default StatistiquesComponent;
