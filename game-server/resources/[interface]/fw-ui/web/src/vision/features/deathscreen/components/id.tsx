import { useT } from "@/i18n";

interface IDProps {
    data: {
        id: number;
    };
}


const IdComponent: React.FC<IDProps> = ({data}) => {
    const t = useT();

    return (
        <div className='idcontainer'>
            <h1>{t("deathscreen.id.label")} <span>{data.id}</span></h1>
        </div>

    );
};

export default IdComponent;